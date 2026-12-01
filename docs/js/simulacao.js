/* Simulação de nova unidade de saúde.
 *
 * Responde: se uma UBS, UPA ou hospital fosse aberto neste ponto, quantas pessoas sairiam da
 * desassistência, quem são elas por faixa de renda e quanto cairia a carga das unidades vizinhas.
 *
 * Acrescentar uma única unidade não exige recalcular o vizinho mais próximo de todos os setores:
 * a distância nova de cada setor é o menor valor entre a distância que ele já tinha e a distância
 * até o ponto novo.
 *
 * A coordenada do clique vem do próprio Vega, por um sinal que usa invert() sobre a projeção do
 * mapa (ver o patch em js/index.js). Aqui ela chega já em longitude e latitude.
 *
 * Toda a simulação é feita em linha reta, com as colunas x/y em metros (SIRGAS 2000 / UTM 24S).
 * A distância pela malha viária não se recalcula no navegador.
 *
 * Os setores ficam como uma lista de linhas, iguais às do setores.csv, para a lógica se ler
 * como no pandas: `setor.dist_ubs`, `setor.un_ubs`, `setor.cls_ubs`...
 */
"use strict";

const Simulacao = (() => {
  const SUFIXO = { UBS: "ubs", UPA: "upa", Hospital: "hosp" };   // Nível: sufixo das colunas
  const FAIXAS = ["Até 2 SM", "De 2 a 5 SM", "Mais de 5 SM", "Sem dado"];

  // Acima desta distância do centroide de setor mais próximo, o ponto está no mar ou fora do
  // município. Os centroides distam cerca de 270 m entre si, então a margem é folgada.
  const LIMITE_FORA_M = 1500;

  // Longitude e latitude -> metros em SIRGAS 2000 / UTM 24S, o CRS das colunas x/y
  proj4.defs("EPSG:31984",
    "+proj=utm +zone=24 +south +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs");
  const paraMetros = (lon, lat) => proj4("EPSG:4326", "EPSG:31984").forward([lon, lat]);

  // Preenchido por carregar(): { setores, unidades, populacaoTotal, limiares, fatorRigido }
  let dados = null;

  // Utilitários
  const soma = (setores) => setores.reduce((total, s) => total + s.populacao, 0);

  function agrupar(lista, chave) {
    const grupos = new Map();
    for (const item of lista) {
      const k = chave(item);
      if (!grupos.has(k)) grupos.set(k, []);
      grupos.get(k).push(item);
    }
    return grupos;
  }

  /** Mediana ponderada por `pesos` (mesmo critério do `quantil_ponderado` do preprocessing.ipynb). */
  function medianaPonderada(valores, pesos) {
    const indices = valores.map((_, i) => i).sort((a, b) => valores[a] - valores[b]);
    const pesoTotal = pesos.reduce((total, p) => total + p, 0);
    let acumulado = 0;
    for (const i of indices) {
      acumulado += pesos[i];
      if (acumulado >= pesoTotal / 2) return valores[i];
    }
    return valores[indices[indices.length - 1]];
  }

  // ---------------------------------------------------------------------------
  // Leitura dos dados
  // ---------------------------------------------------------------------------

  async function carregar(pasta = "data/") {
    const [textoSetores, textoUnidades, meta] = await Promise.all([
      fetch(pasta + "setores.csv").then((r) => r.text()),
      fetch(pasta + "unidades.csv").then((r) => r.text()),
      fetch(pasta + "metadados.json").then((r) => r.json()),
    ]);

    // Os códigos são identificadores: têm de continuar texto, ou perdem zeros à esquerda
    const tipos = { CD_SETOR: "string", CD_BAIRRO: "string", populacao: "number", x: "number", y: "number" };
    for (const k of Object.values(SUFIXO)) {
      Object.assign(tipos, {
        [`dist_${k}`]: "number", [`cls_${k}`]: "number", [`un_${k}`]: "string",
        [`dist_via_${k}`]: "number", [`un_via_${k}`]: "string",
      });
    }
    const setores = vega.read(textoSetores, { type: "csv", parse: tipos });
    // No CSV o booleano é o texto "True"/"False" (o leitor do Vega leria "False" como verdadeiro).
    // Esta coluna é lida, nunca recalculada: renda_sm vem arredondado em duas casas, e
    // recalcular classificaria errado 23 setores.
    for (const s of setores) s.vulneravel = s.vulneravel === "True";

    const unidades = vega.read(textoUnidades, { type: "csv", parse: { id: "string", carga: "number" } });

    dados = {
      setores,
      unidades: new Map(unidades.map((u) => [u.id, u])),
      populacaoTotal: soma(setores),
      limiares: meta.limiares_m,                 // { UBS: [moderado, severo], ... }
      fatorRigido: meta.limiar_rigido.fator,
    };
  }

  const pronto = () => dados !== null;

  // ---------------------------------------------------------------------------
  // Simulação
  // ---------------------------------------------------------------------------

  /** Classe de desassistência de uma distância: 0 adequada, 1 moderada, 2 severa.
   *  O limiar é mais rígido nos setores vulneráveis, igual ao preprocessing.ipynb. */
  function classificar(dist, vulneravel, nivel) {
    const [moderado, severo] = dados.limiares[nivel];
    const fator = vulneravel ? dados.fatorRigido : 1;
    if (dist > severo * fator) return 2;
    if (dist > moderado * fator) return 1;
    return 0;
  }

  /**
   * Abre uma unidade de `nivel` em (lon, lat) e devolve o efeito.
   * Devolve { fora: true } se o ponto cair no mar ou fora do município,
   * e null se os dados ainda não tiverem sido carregados.
   */
  function simular(lon, lat, nivel) {
    if (!dados) return null;
    const k = SUFIXO[nivel];
    const [x, y] = paraMetros(lon, lat);

    // Passo 1: distância de cada setor até o ponto novo
    const distNova = dados.setores.map((s) => Math.hypot(s.x - x, s.y - y));
    if (Math.min(...distNova) > LIMITE_FORA_M) return { fora: true, lon, lat };

    // Passo 2: situação de cada setor com a unidade nova. O setor só "migra" para ela
    // se ela ficar mais perto do que a unidade que ele já tinha.
    const situacao = dados.setores.map((setor, i) => {
      const distAntes = setor[`dist_${k}`];
      const classeAntes = setor[`cls_${k}`];
      const migrou = distNova[i] < distAntes;
      const dist = migrou ? distNova[i] : distAntes;
      const classe = migrou ? classificar(dist, setor.vulneravel, nivel) : classeAntes;
      return { setor, migrou, dist, classeAntes, classe };
    });

    // Passo 3: resumo
    const migrados = situacao.filter((s) => s.migrou);
    const mudam = migrados.filter((s) => s.classe !== s.classeAntes);
    const saem = mudam.filter((s) => s.classeAntes > 0 && s.classe === 0);
    const saemDaSevera = mudam.filter((s) => s.classeAntes === 2 && s.classe < 2);
    const populacao = (lista) => soma(lista.map((s) => s.setor));
    const cargaNova = populacao(migrados);

    // Unidades existentes que perdem população para a nova, da que mais perde para a que menos perde
    const unidadesAliviadas = [...agrupar(migrados, (s) => s.setor[`un_${k}`])]
      .map(([id, lista]) => {
        const u = dados.unidades.get(id);
        const perde = populacao(lista);
        const cargaAntes = u ? u.carga : 0;
        return { id, nome: u ? u.nome : id, cargaAntes, cargaDepois: cargaAntes - perde, perde };
      })
      .sort((a, b) => b.perde - a.perde);

    return {
      fora: false, nivel, lon, lat,
      cargaNova,
      setoresQueMigram: migrados.length,
      saemDaDesassistencia: populacao(saem),
      saemDaSevera: populacao(saemDaSevera),
      pctDaCidade: (100 * populacao(saem)) / dados.populacaoTotal,
      porFaixa: Object.fromEntries(FAIXAS.map((f) =>
        [f, populacao(saem.filter((s) => s.setor.faixa_renda === f))])),
      unidadesAliviadas,
      setoresQueMudam: mudam.map((s) =>
        ({ CD_SETOR: s.setor.CD_SETOR, classeAntes: s.classeAntes, classeDepois: s.classe })),
      // Distância e classe novas de cada setor que passa a ter a unidade nova como a mais próxima
      // (o painel as usa para recalcular os indicadores, as barras de renda e as cores do mapa)
      migrados: migrados.map((s) => ({ CD_SETOR: s.setor.CD_SETOR, dist: s.dist, classe: s.classe })),
      bairros: agregarPorBairro(situacao, k, cargaNova, unidadesAliviadas),
    };
  }

  /**
   * Indicadores de cada bairro com a nova unidade: distância mediana e carga média por unidade
   * (ponderadas pela população) e a desassistência (% além do limiar, % severa).
   * Mesma lógica de `indicadores_bairro`, no preprocessing.ipynb.
   */
  function agregarPorBairro(situacao, k, cargaNova, unidadesAliviadas) {
    // Carga de cada unidade depois da simulação: as aliviadas perdem a população que migrou
    const cargaDepois = new Map([...dados.unidades].map(([id, u]) => [id, u.carga]));
    for (const u of unidadesAliviadas) cargaDepois.set(u.id, u.cargaDepois);
    const cargaDoSetor = (s) => (s.migrou ? cargaNova : cargaDepois.get(s.setor[`un_${k}`]) || 0);

    const resumo = new Map();
    for (const [cd, lista] of agrupar(situacao, (s) => s.setor.CD_BAIRRO)) {
      const pesos = lista.map((s) => s.setor.populacao);
      const pop = soma(lista.map((s) => s.setor));
      if (pop === 0) continue;
      const popDe = (filtro) => soma(lista.filter(filtro).map((s) => s.setor));
      resumo.set(cd, {
        dist: medianaPonderada(lista.map((s) => s.dist), pesos),
        carga: lista.reduce((total, s) => total + cargaDoSetor(s) * s.setor.populacao, 0) / pop,
        pctFora: (100 * popDe((s) => s.classe >= 1)) / pop,
        pctSevera: (100 * popDe((s) => s.classe === 2)) / pop,
      });
    }
    return resumo;
  }

  /**
   * Devolve uma cópia de `linhasBase` (o dataset `bairros_longo` do painel) com as linhas do
   * nível simulado, em linha reta, substituídas pelos valores recalculados.
   * As fórmulas de arredondamento e de `ordem` são as mesmas de `montar_bairros_longo`, no charts.ipynb.
   */
  function recalcularBairrosLongo(linhasBase, resultado) {
    return linhasBase.map((linha) => {
      const r = resultado.bairros.get(linha.CD_BAIRRO);
      if (linha.nivel !== resultado.nivel || linha.base !== "Linha reta" || !r) return linha;
      const pctFora = Math.round(r.pctFora * 10) / 10;
      const pctSevera = Math.round(r.pctSevera * 10) / 10;
      return {
        ...linha,
        dist: Math.round(r.dist),
        carga: Math.round(r.carga),
        pct_fora: pctFora,
        pct_sev: pctSevera,
        pct_mod: Math.round((pctFora - pctSevera) * 10) / 10,
        ordem: pctFora * 1000 + pctSevera + linha.populacao / 1e7,
      };
    });
  }

  /** Mesma ideia, para o dataset `coordenadas` das coordenadas paralelas: só os dois eixos
   *  do nível simulado (distância e carga) mudam; renda e os outros níveis ficam como estão. */
  function recalcularCoordenadas(linhasBase, resultado) {
    const eixoDist = `${resultado.nivel}|distância (m)`;
    const eixoCarga = `${resultado.nivel}|carga (pessoas)`;
    return linhasBase.map((linha) => {
      const r = resultado.bairros.get(linha.CD_BAIRRO);
      if (linha.base !== "Linha reta" || !r) return linha;
      if (linha.eixo === eixoDist) return { ...linha, valor: Math.round(r.dist) };
      if (linha.eixo === eixoCarga) return { ...linha, valor: Math.round(r.carga) };
      return linha;
    });
  }

  // ---------------------------------------------------------------------------
  // Território de uma unidade existente
  // ---------------------------------------------------------------------------

  /**
   * Setores que têm `id` como unidade mais próxima no nível e na base dados, ou seja,
   * o território de que aquela unidade é a referência geográfica.
   * `base` é "Linha reta" ou "Pelas vias".
   */
  function setoresDaUnidade(id, nivel, base) {
    if (!dados) return null;
    const coluna = (base === "Pelas vias" ? "via_" : "") + SUFIXO[nivel];   // ex.: "via_ubs"
    const territorio = dados.setores.filter((s) => s[`un_${coluna}`] === String(id));
    const populacao = soma(territorio);
    const distancias = territorio.map((s) => s[`dist_${coluna}`]);
    const somaDistancias = territorio.reduce((total, s) => total + s.populacao * s[`dist_${coluna}`], 0);

    return {
      base,
      setores: territorio.map((s) => s.CD_SETOR),
      populacao,
      // Mediana seria mais robusta, mas a média ponderada basta para situar a leitura
      distanciaMedia: populacao ? Math.round(somaDistancias / populacao) : 0,
      distanciaMaxima: Math.round(Math.max(0, ...distancias)),
      porFaixa: Object.fromEntries(FAIXAS.map((f) =>
        [f, soma(territorio.filter((s) => s.faixa_renda === f))])),
    };
  }

  return { carregar, pronto, simular, setoresDaUnidade, recalcularBairrosLongo, recalcularCoordenadas };
})();
