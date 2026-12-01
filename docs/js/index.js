"use strict";

// Configuração
const ESPECIFICACOES = {
  largo: "specs/painel_largo.json",
  estreito: "specs/painel_estreito.json",
};
const SINAL_CLIQUE = "ponto_clicado";
const SINAL_ITEM = "item_clicado";
// Mesma ordem do charts.ipynb: a classe 0 é "Adequada", a 2 é "Severa"
const CLASSES = ["Adequada", "Moderada", "Severa"];
// Um tom por nível de cuidado, igual ao COR_NIVEL do charts.ipynb. A cor do território
// vai pronta para o mapa, porque lá ela é usada como valor literal, sem escala.
const COR_NIVEL = { UBS: "#3E6B68", UPA: "#B8864B", Hospital: "#5B3A4A" };
// Versões claras dos mesmos tons, para o fundo escuro da aba de resultado
const COR_NIVEL_CLARA = { UBS: "#8CC2BC", UPA: "#E2B877", Hospital: "#e0b7bb" };
// Em telas mais estreitas, usa o painel de uma coluna. Com a aba aberta, o painel largo
// (1340 px) pode ganhar rolagem horizontal abaixo de ~1700 px; para nunca ter rolagem,
// some a largura da aba: 1340 + 360.
const LARGURA_MINIMA_LARGO = 1340;
const PADRAO = { nivel: "UBS", base: "Pelas vias" };

// Números no formato brasileiro (1.592.122 e 44,6)
const LOCALE_PT_BR = { decimal: ",", thousands: ".", grouping: [3], currency: ["R$", ""] };

// Estado
const estado = { ...PADRAO };
let leiauteAtual = null;
let visao = null;                    // A "view" do Vega, usada para mudar os controles
let montagem = 0;                    // Evita que duas montagens simultâneas se atropelem
let modoSimulacao = false;
let baseAntesDaSimulacao = null;    // base escolhida antes de a simulação forçar "Linha reta"
function escolherBase(valor) {      // marca o rádio e aplica ao painel
  document.querySelector(`input[name="base"][value="${valor}"]`).checked = true;
  aplicarControle("base", valor);
}
// Os dados originais de "bairros_longo" e "coordenadas" (ranking, dispersão e coordenadas
// paralelas), capturados a cada montagem, para recalcular durante a simulação e depois repor.
let baseBairrosLongo = null;
let baseCoordenadas = null;
// As linhas de "setores_longo" em linha reta, pela chave setor|nível|base, com os valores
// originais dos campos que a simulação altera; e as chaves alteradas pela simulação atual.
let linhasDosSetores = null;
let setoresAlterados = [];
const cacheEspecificacoes = new Map();

const areaPainel = document.getElementById("painel");
const areaCartao = document.getElementById("cartao");
const areaAba = document.getElementById("aba");
const areaAviso = document.getElementById("aviso");
const areaDica = document.getElementById("dica");
const botaoSimular = document.getElementById("simular");
const caixaBusca = document.getElementById("busca");
const campoBusca = document.getElementById("busca-bairro");
const botaoLimparBusca = document.getElementById("busca-limpar");
const listaBairros = document.getElementById("lista-bairros");
const TEXTO_DICA = areaDica.textContent.trim();
const DICA_SIMULANDO =
  "Clique em qualquer ponto do mapa para abrir ali uma unidade do nível escolhido. " +
  "A simulação usa sempre a distância em linha reta.";

const numero = new Intl.NumberFormat("pt-BR");
const decimal = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const grau = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 5, maximumFractionDigits: 5 });

// Utilitários
const escolherLeiaute = () =>
  document.documentElement.clientWidth >= LARGURA_MINIMA_LARGO ? "largo" : "estreito";

function mostrarMensagem(titulo, detalhe, erro = false) {
  areaPainel.setAttribute("aria-busy", erro ? "false" : "true");
  areaPainel.replaceChildren();
  const caixa = document.createElement("div");
  caixa.className = "estado" + (erro ? " estado--erro" : "");
  caixa.id = "estado";
  if (!erro) {
    const giro = document.createElement("div");
    giro.className = "giro";
    giro.setAttribute("aria-hidden", "true");
    caixa.append(giro);
  }
  const forte = document.createElement("strong");
  forte.textContent = titulo;
  caixa.append(forte);
  if (detalhe) {
    const texto = document.createElement("span");
    texto.innerHTML = detalhe;
    caixa.append(texto);
  }
  areaPainel.append(caixa);
}

// Espera as fontes ficarem prontas (o canvas desenha com a fonte que já carregou)
async function aguardarFontes() {
  if (!document.fonts || !document.fonts.load) return;
  const pedidos = [
    '700 18px Fraunces', '400 12px "IBM Plex Sans"', '600 12px "IBM Plex Sans"', '500 11px "IBM Plex Mono"',
  ].map((fonte) => document.fonts.load(fonte));
  const limite = new Promise((resolver) => setTimeout(resolver, 2500));
  await Promise.race([Promise.allSettled(pedidos), limite]);
}

async function carregarEspecificacao(leiaute) {
  if (!cacheEspecificacoes.has(leiaute)) {
    // "no-cache" obriga o navegador a confirmar com o servidor se o arquivo mudou.
    // Sem isso, depois de regerar as especificações o navegador serve a versão antiga,
    // que não tem as camadas da simulação, e o clique no mapa não desenha nada.
    const resposta = await fetch(ESPECIFICACOES[leiaute], { cache: "no-cache" });
    if (!resposta.ok) throw new Error(`HTTP ${resposta.status} em ${ESPECIFICACOES[leiaute]}`);
    cacheEspecificacoes.set(leiaute, await resposta.text());
  }
  // Cada montagem recebe uma cópia nova (o Vega-Embed pode alterar o objeto)
  return JSON.parse(cacheEspecificacoes.get(leiaute));
}

/* Acrescenta à especificação Vega já compilada um sinal que devolve a coordenada de
   qualquer ponto clicado no mapa.

   O Vega-Lite sozinho não sabe fazer isso: as seleções dele devolvem o dado de uma marca
   existente, nunca um ponto arbitrário. Em Vega são poucas linhas, e `invert` usa a própria
   projeção do mapa — por isso funciona igual no painel largo e no estreito, que têm mapas de
   tamanhos diferentes.

   A projeção fica no escopo de um grupo, então o sinal é declarado lá dentro e escreve no
   sinal externo com `push: "outer"`. A marca de mapa é encontrada pelo transform `geoshape`,
   que carrega o nome da projeção: assim nada aqui depende de como o Altair nomeia as coisas. */
function acrescentarSinalDeClique(especificacaoVega) {
  let alvo = null;
  (function vasculhar(no, grupoPai) {
    if (!no || !Array.isArray(no.marks)) return;
    for (const marca of no.marks) {
      const geo = (marca.transform || []).find((t) => t.type === "geoshape");
      if (geo && !alvo) alvo = { projecao: geo.projection, grupo: grupoPai };
      vasculhar(marca, marca.type === "group" ? marca : grupoPai);
    }
  })(especificacaoVega, null);

  if (!alvo || !alvo.grupo) {
    console.warn("Mapa não encontrado na especificação: a simulação fica indisponível.");
    return especificacaoVega;
  }

  especificacaoVega.signals = especificacaoVega.signals || [];
  especificacaoVega.signals.push({ name: SINAL_CLIQUE, value: null });
  especificacaoVega.signals.push({ name: SINAL_ITEM, value: null });

  alvo.grupo.signals = alvo.grupo.signals || [];
  alvo.grupo.signals.push({
    name: SINAL_CLIQUE,
    push: "outer",
    on: [{ events: "click", update: `invert('${alvo.projecao}', xy(group()))` }],
  });
  // `datum` é o dado da marca sob o cursor: a unidade, quando o clique cai num ponto,
  // ou o setor, quando cai no mapa. É assim que sabemos em qual unidade se clicou.
  alvo.grupo.signals.push({
    name: SINAL_ITEM,
    push: "outer",
    on: [{ events: "click", update: "datum" }],
  });

  return especificacaoVega;
}

// Montagem do painel
async function montar(leiaute) {
  const minhaVez = ++montagem;
  mostrarMensagem("Carregando o painel…", "Os dados são lidos uma única vez.");
  try {
    const [especificacao] = await Promise.all([carregarEspecificacao(leiaute), aguardarFontes()]);
    if (minhaVez !== montagem) return;    // Chegou outra montagem mais nova

    areaPainel.replaceChildren();
    const resultado = await vegaEmbed(areaPainel, especificacao, {
      // SVG, e não canvas: com canvas, os eventos no escopo do grupo do mapa não
      // chegam aos sinais, e nem o clique de simulação nem a seleção de bairro pelo
      // mapa funcionam. Medido: os dois renderizadores desenham igual, e o SVG ainda
      // deixa o contorno dos bairros parar de interceptar o clique.
      renderer: "svg",
      actions: false,
      formatLocale: LOCALE_PT_BR,
      patch: acrescentarSinalDeClique,
    });
    if (minhaVez !== montagem) { resultado.finalize(); return; }

    if (visao) visao.finalize();
    visao = resultado.view;
    leiauteAtual = leiaute;
    prepararBusca();
    areaPainel.setAttribute("aria-busy", "false");

    // Guarda os dados originais do ranking, da dispersão e das coordenadas paralelas,
    // para recalculá-los durante a simulação (ver desenharResultado) e repor depois.
    baseBairrosLongo = visao.data("bairros_longo").map((linha) => ({ ...linha }));
    baseCoordenadas = visao.data("coordenadas").map((linha) => ({ ...linha }));
    linhasDosSetores = new Map(visao.data("setores_longo")
      .filter((linha) => linha.base === "Linha reta")
      .map((linha) => [linha.chave, { linha, original: copiarCamposSimulados(linha) }]));
    setoresAlterados = [];

    // A simulação reage ao sinal, não a um clique no DOM: assim, clique fora do
    // mapa simplesmente não chega aqui. O setTimeout deixa o Vega terminar de processar
    // o clique antes de a página mandar dados novos; chamados durante o processamento,
    // os runAsync() da página dariam "Dataflow already running".
    visao.addSignalListener(SINAL_CLIQUE, (_, coordenada) => setTimeout(() => aoClicarNoMapa(coordenada)));
    visao.addSignalListener(SINAL_ITEM, (_, dado) => setTimeout(() => aoClicarEmItem(dado)));

    // Aplica ao painel o que já está escolhido na barra de controles
    await visao.signal("nivel", estado.nivel).signal("base", estado.base).runAsync();
  } catch (erro) {
    console.error(erro);
    mostrarMensagem(
      "Não foi possível carregar o painel",
      `Se você abriu o arquivo direto no navegador, rode <code>python3 -m http.server</code> dentro da pasta
       <code>docs</code> e acesse <code>localhost:8000</code>.<br>Detalhe: ${String(erro.message || erro)}`,
      true,
    );
  }
}

// ---------------------------------------------------------------------
// Busca de bairro
// ---------------------------------------------------------------------
// A busca grava no mesmo armazém ("bairro_store") em que o Vega guarda o clique numa
// linha, barra ou polígono. Por isso ela filtra o painel inteiro, como o clique, e o
// campo acompanha qualquer seleção feita nos gráficos.
const semAcento = (texto) => texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
let bairrosPorNome = new Map();     // nome sem acento -> { codigo, nome }
let nomePorCodigo = new Map();      // código do bairro -> nome

/* Lê os bairros do painel já montado e liga o campo a esta montagem da visão. */
function prepararBusca() {
  const dados = new Map();
  for (const linha of visao.data("coordenadas")) dados.set(String(linha.CD_BAIRRO), linha.nome_bairro);
  nomePorCodigo = dados;
  bairrosPorNome = new Map([...dados].map(([codigo, nome]) => [semAcento(nome), { codigo, nome }]));

  listaBairros.replaceChildren(...[...dados.values()]
    .sort((a, b) => a.localeCompare(b, "pt-BR"))
    .map((nome) => Object.assign(document.createElement("option"), { value: nome })));

  campoBusca.value = "";
  atualizarBusca();
  campoBusca.disabled = modoSimulacao;
  caixaBusca.classList.toggle("busca--travada", modoSimulacao);

  // Um clique num gráfico (ou o botão Reiniciar) muda o armazém: o campo mostra o bairro
  visao.addDataListener("bairro_store", (_, tuplas) => {
    const codigo = tuplas.length ? String(tuplas[0].values[0]) : null;
    campoBusca.value = codigo ? nomePorCodigo.get(codigo) || "" : "";
    atualizarBusca();
  });
}

function atualizarBusca(semResultado = false) {
  botaoLimparBusca.hidden = campoBusca.value === "";
  caixaBusca.classList.toggle("busca--sem-resultado", semResultado);
  campoBusca.setAttribute("aria-invalid", String(semResultado));
}

/* Acha o bairro digitado: o nome inteiro, ou o único nome que contém o texto. */
function acharBairro(texto) {
  const consulta = semAcento(texto);
  if (!consulta) return null;
  if (bairrosPorNome.has(consulta)) return bairrosPorNome.get(consulta);
  const candidatos = [...bairrosPorNome].filter(([nome]) => nome.includes(consulta));
  return candidatos.length === 1 ? candidatos[0][1] : null;
}

async function selecionarBairro(codigo) {
  if (!visao) return;
  const mudanca = vega.changeset().remove(() => true);
  if (codigo) {
    mudanca.insert({ unit: "", fields: [{ type: "E", field: "CD_BAIRRO" }], values: [codigo] });
  }
  await visao.change("bairro_store", mudanca).runAsync();
}

campoBusca.addEventListener("input", () => {
  atualizarBusca();
  if (campoBusca.value === "") { selecionarBairro(null); return; }
  // Escolher uma sugestão da lista (ou digitar o nome inteiro) já aplica o filtro
  const exato = bairrosPorNome.get(semAcento(campoBusca.value));
  if (exato) selecionarBairro(exato.codigo);
});

// Enter ou sair do campo: aceita também um trecho que só combine com um bairro
campoBusca.addEventListener("change", () => {
  if (campoBusca.value === "") return;
  const achado = acharBairro(campoBusca.value);
  if (achado) {
    campoBusca.value = achado.nome;
    atualizarBusca();
    selecionarBairro(achado.codigo);
  } else {
    // Sem bairro correspondente, o painel não fica filtrado por um bairro que o campo não mostra
    atualizarBusca(true);
    selecionarBairro(null);
  }
});

campoBusca.addEventListener("keydown", (evento) => {
  if (evento.key === "Escape" && campoBusca.value) {
    evento.preventDefault();
    campoBusca.value = "";
    atualizarBusca();
    selecionarBairro(null);
  }
});

botaoLimparBusca.addEventListener("click", () => {
  campoBusca.value = "";
  atualizarBusca();
  selecionarBairro(null);
  campoBusca.focus();
});

// Controles
function aplicarControle(nome, valor) {
  estado[nome] = valor;
  if (visao) visao.signal(nome, valor).runAsync();
}

document.querySelectorAll('input[name="nivel"], input[name="base"]').forEach((entrada) => {
  entrada.addEventListener("change", () => {
    aplicarControle(entrada.name, entrada.value);
    if (modoSimulacao) {
      // Trocar de nível reaproveita o ponto: a pergunta vira "e se fosse uma UPA aqui?"
      if (entrada.name === "nivel") {
        if (ultimoPonto) desenharResultado();
        else avisoDeInstrucao();
      }
    } else if (unidadeSelecionada) {
      // Trocar o nível troca as unidades no mapa, então o território destacado perde sentido.
      // Trocar a base mantém a unidade, mas muda quais setores ela atende.
      if (entrada.name === "nivel") esconderCartao();
      else desenharUnidade();
    }
  });
});

// ---------------------------------------------------------------------
// Simulação de nova unidade
// ---------------------------------------------------------------------
let ultimoPonto = null;                       // [lon, lat] do último clique aceito
let unidadeSelecionada = null;                // unidade existente cujo território está destacado

const criar = (tag, classe, texto) => {
  const no = document.createElement(tag);
  if (classe) no.className = classe;
  if (texto !== undefined) no.textContent = texto;
  return no;
};

function travarBase(travar) {
  const caixa = document.getElementById("segmentado-base");
  caixa.classList.toggle("segmentado--travado", travar);
  caixa.querySelectorAll("input").forEach((entrada) => { entrada.disabled = travar; });
}

// ---- Aviso flutuante (toast) ----
let temporizadorAviso = null;

function mostrarAviso(texto, erro = false) {
  clearTimeout(temporizadorAviso);
  areaAviso.textContent = texto;
  areaAviso.classList.toggle("aviso--erro", erro);
  areaAviso.classList.add("visivel");
  areaAviso.setAttribute("aria-hidden", "false");
  if (erro) {
    temporizadorAviso = setTimeout(() => {
      if (modoSimulacao && !cartaoAberto()) avisoDeInstrucao(); else esconderAviso();
    }, 4500);
  }
}

function esconderAviso() {
  clearTimeout(temporizadorAviso);
  areaAviso.classList.remove("visivel");
  areaAviso.setAttribute("aria-hidden", "true");
}

function avisoDeInstrucao() {
  const artigo = estado.nivel === "Hospital" ? "um" : "uma";
  mostrarAviso(`Clique no mapa para abrir ${artigo} ${estado.nivel} ali.`);
}

// ---- Aba lateral ----
const cartaoAberto = () => document.body.classList.contains("com-cartao");

/** Abre a aba: ela desliza da direita e a página abre espaço para ela (shift). */
function abrirCartao(nivel = estado.nivel) {
  areaAba.style.setProperty("--nivel", COR_NIVEL_CLARA[nivel] || "#8CC2BC");
  areaAba.setAttribute("aria-hidden", "false");
  document.body.classList.add("com-cartao");
}

/** Só recolhe a aba, sem mexer no resto. O conteúdo fica até ela sair de vista. */
function recolherAba() {
  document.body.classList.remove("com-cartao");
  areaAba.setAttribute("aria-hidden", "true");
}

/** Botão x e tecla Esc: na simulação, volta a convidar para clicar; fora dela, limpa tudo. */
function fecharAba() {
  if (!modoSimulacao) { esconderCartao(); return; }
  recolherAba();
  ultimoPonto = null;
  enviarAoMapa(null);
  restaurarBairrosECoordenadas();
  avisoDeInstrucao();
}

document.getElementById("fechar-aba").addEventListener("click", fecharAba);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && cartaoAberto()) fecharAba();
});

function esconderCartao() {
  recolherAba();
  esconderAviso();
  setTimeout(() => { if (!cartaoAberto()) areaCartao.replaceChildren(); }, 450);
  ultimoPonto = null;
  enviarAoMapa(null);
  limparUnidade();
  restaurarBairrosECoordenadas();
}

/* Troca todo o conteúdo de um dataset nomeado do Vega. Precisa ser remover-e-depois-inserir
   em dois passos (dois runAsync): "bairros_longo" e "coordenadas" alimentam mais de um
   gráfico ao mesmo tempo, e removida e inserida no mesmo changeset, o Vega casa as linhas
   antigas com as novas pela chave (CD_BAIRRO/nivel/base) e fica com os valores antigos. */
async function substituirDataset(nome, linhas) {
  await visao.change(nome, vega.changeset().remove(() => true)).runAsync();
  await visao.change(nome, vega.changeset().insert(linhas)).runAsync();
}

/* Repõe o ranking, a dispersão e as coordenadas paralelas como estavam antes da simulação. */
async function restaurarBairrosECoordenadas() {
  if (!visao) return;
  await substituirDataset("bairros_longo", baseBairrosLongo.map((linha) => ({ ...linha })));
  await substituirDataset("coordenadas", baseCoordenadas.map((linha) => ({ ...linha })));
}

/* Manda ao painel o resultado da simulação (ou o desfaz, com null): os setores que mudam de
   classe e a posição da unidade simulada, que vão para conjuntos declarados vazios na
   especificação (ver `exportar`, no charts.ipynb), e as linhas novas de "setores_longo".
   O desenho continua todo do Vega-Lite, só os números é que vêm daqui. */
function enviarAoMapa(resultado) {
  if (!visao) return;
  const valido = resultado && !resultado.fora;
  const setores = valido
    ? resultado.setoresQueMudam.map((s) => ({
        CD_SETOR: s.CD_SETOR, classe_depois: CLASSES[s.classeDepois] }))
    : [];
  const ponto = valido
    ? [{ lon: resultado.lon, lat: resultado.lat, nivel: resultado.nivel,
         rotulo: `${resultado.nivel} simulada · ${numero.format(resultado.cargaNova)} pessoas` }]
    : [];
  // Num só ciclo do Vega: as camadas da simulação, o véu dos gráficos que não se recalculam
  // e as linhas de "setores_longo" (indicadores, barras de renda e cores do mapa)
  visao
    .data("sim_setores", setores)
    .data("sim_ponto", ponto)
    .signal("simulando", Boolean(valido))
    .change("setores_longo", mudancasNosSetores(valido ? resultado : null))
    .runAsync();
}

// Os campos de "setores_longo" que a simulação altera (os mesmos de montar_setores_longo, no charts.ipynb)
const copiarCamposSimulados = (linha) => ({
  dist: linha.dist, classe: linha.classe, unidade: linha.unidade,
  pop_fora: linha.pop_fora, pop_severa: linha.pop_severa,
});

/* Changeset que desfaz a simulação anterior em "setores_longo" e aplica a nova (ou só
   desfaz, com resultado null). Só mudam os setores que migram para a unidade nova.
   `modify` altera as linhas no lugar, sem o problema de remover e inserir de substituirDataset. */
function mudancasNosSetores(resultado) {
  const mudancas = vega.changeset();
  const alterar = (linha, valores) => {
    for (const [campo, valor] of Object.entries(valores)) mudancas.modify(linha, campo, valor);
  };

  for (const chave of setoresAlterados) {
    const { linha, original } = linhasDosSetores.get(chave);
    alterar(linha, original);
  }
  setoresAlterados = [];
  if (!resultado) return mudancas;

  for (const m of resultado.migrados) {
    const chave = `${m.CD_SETOR}|${resultado.nivel}|Linha reta`;
    const { linha } = linhasDosSetores.get(chave);
    const classe = CLASSES[m.classe];
    alterar(linha, {
      dist: Math.round(m.dist),
      classe,
      unidade: `${resultado.nivel} simulada`,
      pop_fora: classe !== "Adequada" ? linha.populacao : 0,
      pop_severa: classe === "Severa" ? linha.populacao : 0,
    });
    setoresAlterados.push(chave);
  }
  return mudancas;
}

/* Lê os dados da simulação na primeira vez em que são pedidos, com um aviso enquanto isso.
   Devolve false se a leitura falhar. */
async function garantirDados() {
  if (Simulacao.pronto()) return true;
  mostrarAviso("Carregando os dados…");
  try {
    await Simulacao.carregar("data/");
    esconderAviso();
    return true;
  } catch (erro) {
    mostrarAviso("Não foi possível carregar os dados. " + String(erro.message || erro), true);
    return false;
  }
}

async function alternarSimulacao() {
  modoSimulacao = !modoSimulacao;
  botaoSimular.setAttribute("aria-pressed", String(modoSimulacao));
  botaoSimular.textContent = modoSimulacao ? "SAIR DA SIMULAÇÃO" : "SIMULAR NOVA UNIDADE";
  areaDica.textContent = modoSimulacao ? DICA_SIMULANDO : TEXTO_DICA;
  travarBase(modoSimulacao);
  // O clique no mapa da simulação limpa a seleção de bairro; a busca fica parada junto
  campoBusca.disabled = modoSimulacao || !visao;
  caixaBusca.classList.toggle("busca--travada", modoSimulacao);
  document.body.classList.toggle("simulando", modoSimulacao);

  esconderCartao();                           // some com o território de uma unidade existente
  if (!modoSimulacao) {
    // Ao sair, devolve a medida que o usuário tinha antes
    if (baseAntesDaSimulacao) { escolherBase(baseAntesDaSimulacao); baseAntesDaSimulacao = null; }
    return;
  }

  // Leva o mapa e a barra de controles para a tela: é onde o clique vai acontecer
  areaDica.scrollIntoView({ block: "start" });

  // A nova unidade só pode ser avaliada em linha reta: a distância pela malha
  // viária não se recalcula no navegador.
  if (estado.base !== "Linha reta") {
    baseAntesDaSimulacao = estado.base;      // guarda antes de forçar
    escolherBase("Linha reta");
  }

  if (!(await garantirDados())) return;
  if (modoSimulacao) avisoDeInstrucao();
}

botaoSimular.addEventListener("click", alternarSimulacao);

async function aoClicarNoMapa(coordenada) {
  if (!modoSimulacao || !Array.isArray(coordenada)) return;
  ultimoPonto = coordenada;
  desenharResultado();
  // Durante a simulação o clique não deve também filtrar o painel por bairro.
  // O Vega grava a seleção no mesmo clique, então a limpeza espera o ciclo terminar:
  // feita antes, ela é desfeita e o bairro aparece contornado em vinho.
  if (!visao) return;
  await visao.runAsync();
  await visao.change("bairro_store", vega.changeset().remove(() => true)).runAsync();
}

function desenharResultado() {
  if (!ultimoPonto || !Simulacao.pronto()) return;
  const resultado = Simulacao.simular(ultimoPonto[0], ultimoPonto[1], estado.nivel);
  if (!resultado) return;
  if (resultado.fora) {
    recolherAba();
    mostrarAviso("Esse ponto está fora de Fortaleza. Clique dentro da cidade.", true);
    enviarAoMapa(null);
    restaurarBairrosECoordenadas();
    return;
  }
  esconderAviso();
  // A aba primeiro: se o mapa falhar, o resultado ainda aparece
  montarCartao(resultado);
  enviarAoMapa(resultado);
  atualizarBairrosECoordenadas(resultado);
}

/* Recalcula o ranking, a dispersão e as coordenadas paralelas com a nova unidade
   (ver recalcularBairrosLongo/recalcularCoordenadas, em simulacao.js). Os indicadores, as
   barras de renda e o mapa se recalculam por "setores_longo" (ver mudancasNosSetores). As
   curvas de cobertura não se recalculam e ficam cobertas pelo véu do sinal "simulando". */
async function atualizarBairrosECoordenadas(resultado) {
  if (!visao) return;
  await substituirDataset("bairros_longo", Simulacao.recalcularBairrosLongo(baseBairrosLongo, resultado));
  await substituirDataset("coordenadas", Simulacao.recalcularCoordenadas(baseCoordenadas, resultado));
}

// ---- Peças do resultado (usadas pelos dois cartões) ----

/** Conta de 0 até o valor em ~700 ms (respeita prefers-reduced-motion). */
function animarNumero(no, valor) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches || valor < 2) {
    no.textContent = numero.format(valor);
    return;
  }
  const inicio = performance.now(), duracao = 700;
  (function passo(agora) {
    const t = Math.min(1, (agora - inicio) / duracao);
    no.textContent = numero.format(Math.round(valor * (1 - Math.pow(1 - t, 3))));
    if (t < 1) requestAnimationFrame(passo);
  })(inicio);
}

function azulejo(valor, texto) {
  const a = criar("div", "sim-tile");
  a.append(criar("b", null, valor), criar("span", null, texto));
  return a;
}

const FAIXAS_RENDA = [
  ["Até 2 SM", "até 2 SM"], ["De 2 a 5 SM", "2 a 5 SM"], ["Mais de 5 SM", "mais de 5 SM"],
];
const OPACIDADE_FAIXA = [1, 0.6, 0.3];

/** Barra empilhada com a divisão por faixa de renda. Devolve null se não há ninguém. */
function secaoRenda(porFaixa, titulo) {
  const total = FAIXAS_RENDA.reduce((t, [f]) => t + (porFaixa[f] || 0), 0);
  if (total === 0) return null;
  const secao = criar("div", "sim-secao");
  secao.append(criar("h3", null, titulo));
  const barra = criar("div", "sim-renda");
  const legenda = criar("div", "sim-legenda");
  FAIXAS_RENDA.forEach(([faixa, rotulo], i) => {
    const v = porFaixa[faixa] || 0;
    if (v > 0) {
      const seg = criar("i");
      seg.style.flex = String(v);
      seg.style.opacity = String(OPACIDADE_FAIXA[i]);
      seg.title = `${rotulo}: ${numero.format(v)} pessoas`;
      barra.append(seg);
    }
    const item = criar("span");
    const ponto = criar("i");
    ponto.style.opacity = String(OPACIDADE_FAIXA[i]);
    item.append(ponto, `${rotulo} `, criar("b", null, `${Math.round((100 * v) / total)}%`));
    legenda.append(item);
  });
  secao.append(barra, legenda);
  return secao;
}

function montarCartao(r) {
  const artigo = r.nivel === "Hospital" ? "um" : "uma";
  const total = r.saemDaDesassistencia;
  const parcela = r.pctDaCidade < 0.05 ? "< 0,1%" : decimal.format(r.pctDaCidade) + "%";

  areaCartao.replaceChildren(criar("p", "sim-eyebrow", `Simulação · ${r.nivel}`));
  areaCartao.append(criar("p", "sim-onde", `${grau.format(r.lat)}°, ${grau.format(r.lon)}°`));

  // Número principal
  const num = criar("span", "sim-num", "0");
  areaCartao.append(num);
  areaCartao.append(criar("p", "sim-rotulo",
    `${total === 1 ? "pessoa sairia" : "pessoas sairiam"} da desassistência ao abrir ${artigo} ${r.nivel} aqui`));
  areaCartao.append(criar("span", "sim-chip", `${parcela} DA CIDADE`));
  animarNumero(num, total);

  // Azulejos
  const azulejos = criar("div", "sim-tiles");
  azulejos.append(
    azulejo(numero.format(r.saemDaSevera), "saem da desassistência severa"),
    azulejo(numero.format(r.cargaNova), `passam a ter esta unidade como a mais próxima, em ${numero.format(r.setoresQueMigram)} setores`),
  );
  areaCartao.append(azulejos);

  // Renda de quem sai da desassistência
  const renda = secaoRenda(r.porFaixa, "Quem sai da desassistência");
  if (renda) areaCartao.append(renda);

  // Unidades aliviadas
  if (r.unidadesAliviadas.length) {
    const secao = criar("div", "sim-secao");
    secao.append(criar("h3", null, "Unidades aliviadas"));
    for (const u of r.unidadesAliviadas.slice(0, 3)) {
      const pctFica = u.cargaAntes > 0 ? Math.max(0, (100 * u.cargaDepois) / u.cargaAntes) : 0;
      const un = criar("div", "sim-un");
      un.append(criar("div", "sim-un__nome", u.nome));
      const barra = criar("div", "sim-un__barra");
      const fica = criar("span", "fica");
      fica.style.width = pctFica + "%";
      barra.append(fica, criar("span", "sai"));
      const nums = criar("div", "sim-un__num");
      nums.append(
        criar("span", null, `${numero.format(u.cargaAntes)} → ${numero.format(u.cargaDepois)}`),
        criar("em", null, `−${numero.format(u.perde)}`),
      );
      un.append(barra, nums);
      secao.append(un);
    }
    areaCartao.append(secao);
  }

  const nota = criar("p", "rodape-nota", "Simulação em linha reta. A carga ");
  nota.append(
    criar("strong", "", "mede demanda geográfica"),
    ", de quantas pessoas a unidade é a referência mais próxima, não a capacidade dela. ",
    criar("em", "", "Clique em outro ponto para testar de novo.")
  );
  areaCartao.append(nota);

  areaCartao.scrollTop = 0;
  abrirCartao(r.nivel);
}

// ---------------------------------------------------------------------
// Território de uma unidade existente: clicar num ponto do mapa destaca
// os setores de que aquela unidade é a mais próxima.
// ---------------------------------------------------------------------

function limparUnidade() {
  unidadeSelecionada = null;
  if (visao) visao.data("sel_setores", []).data("sel_unidade", []).runAsync();
}

async function aoClicarEmItem(dado) {
  if (modoSimulacao) return;                  // na simulação o clique abre uma unidade nova
  // As unidades são as únicas marcas do mapa com código e nível
  const ehUnidade = dado && dado.id !== undefined && dado.nivel !== undefined
                    && dado.lon !== undefined;
  if (!ehUnidade) {
    if (unidadeSelecionada) esconderCartao();  // clicou fora: desfaz o destaque
    return;
  }
  if (!(await garantirDados())) return;
  unidadeSelecionada = dado;
  desenharUnidade();
}

function desenharUnidade() {
  if (!unidadeSelecionada || !Simulacao.pronto()) return;
  const u = unidadeSelecionada;
  const territorio = Simulacao.setoresDaUnidade(u.id, u.nivel, estado.base);
  if (!territorio) return;
  montarCartaoUnidade(u, territorio);
  if (!visao) return;
  visao
    .data("sel_setores", territorio.setores.map((cd) => ({
      CD_SETOR: cd, nivel_sel: u.nivel, cor: COR_NIVEL[u.nivel] || "#3E6B68" })))
    .data("sel_unidade", [{ lon: u.lon, lat: u.lat, rotulo: u.nome }])
    .runAsync();
}

function montarCartaoUnidade(u, t) {
  areaCartao.replaceChildren(criar("p", "sim-eyebrow", `Território · ${u.nivel}`));
  areaCartao.append(criar("h2", "sim-titulo", u.nome));
  areaCartao.append(criar("p", "sim-onde", `CNES ${u.id}`));

  const num = criar("span", "sim-num", "0");
  areaCartao.append(num);
  areaCartao.append(criar("p", "sim-rotulo",
    `${t.populacao === 1 ? "pessoa tem" : "pessoas têm"} esta como a unidade mais próxima, ` +
    `em ${numero.format(t.setores.length)} ${t.setores.length === 1 ? "setor" : "setores"}`));
  animarNumero(num, t.populacao);

  const baixaRenda = t.porFaixa["Até 2 SM"] || 0;
  if (baixaRenda > 0 && t.populacao > 0) {
    areaCartao.append(criar("span", "sim-chip",
      `${decimal.format((100 * baixaRenda) / t.populacao)}% EM SETORES DE ATÉ 2 SM`));
  }

  const base = t.base === "Pelas vias" ? "pelas vias" : "em linha reta";
  const azulejos = criar("div", "sim-tiles");
  azulejos.append(
    azulejo(`${numero.format(t.distanciaMedia)} m`, `distância média ${base}, ponderada pela população`),
    azulejo(`${numero.format(t.distanciaMaxima)} m`, "até o setor mais distante"),
  );
  areaCartao.append(azulejos);

  const renda = secaoRenda(t.porFaixa, "Quem mora no território");
  if (renda) areaCartao.append(renda);

  areaCartao.append(criar("p", "rodape-nota",
    "Território por proximidade: os setores de que esta unidade é a mais próxima. " +
    "Mede demanda geográfica, não a capacidade de atendimento."));
  areaCartao.scrollTop = 0;
  abrirCartao(u.nivel);
}

// Reiniciar: limpa as seleções (bairro e faixa de renda) e volta os controles ao padrão
document.getElementById("reiniciar").addEventListener("click", async () => {
  if (modoSimulacao) await alternarSimulacao();
  for (const [nome, valor] of Object.entries(PADRAO)) {
    estado[nome] = valor;
    document.querySelector(`input[name="${nome}"][value="${valor}"]`).checked = true;
  }
  if (!visao) return;
  for (const armazem of ["bairro_store", "faixa_store"]) {
    visao.change(armazem, vega.changeset().remove(() => true));
  }
  await visao.signal("nivel", PADRAO.nivel).signal("base", PADRAO.base).runAsync();
});

// Troca de painel quando a janela cruza o limite entre largo e estreito
let esperaRedimensionar;
window.addEventListener("resize", () => {
  clearTimeout(esperaRedimensionar);
  esperaRedimensionar = setTimeout(() => {
    const novo = escolherLeiaute();
    if (novo !== leiauteAtual) montar(novo);
  }, 250);
});

montar(escolherLeiaute());
