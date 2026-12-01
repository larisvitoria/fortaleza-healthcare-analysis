<div align="center">

<img src="assets/logo-ufc.svg" alt="Universidade Federal do Ceará" height="80">

# Acesso à Saúde em Fortaleza

## **Quem está longe do cuidado? Acesso a UBS, UPAs e hospitais em Fortaleza.**

**Graduação — Visualização de Dados (CK0266) · 2026.2**

Departamento de Computação · Prof.ª Dr.ª Emanuele Marques Rodrigues Santos

Alunas: Larissa Vitória Santos Menezes (553875) e Maria Cecília Alves Castro (553577)

**[Painel interativo](https://larisvitoria.github.io/fortaleza-healthcare-analysis/)** · **[O que encontramos](https://larisvitoria.github.io/fortaleza-healthcare-analysis/achados.html)** · **[Metodologia](https://larisvitoria.github.io/fortaleza-healthcare-analysis/metodologia.html)**

[![Painel no ar](https://img.shields.io/badge/painel-no%20ar-3E6B68?style=flat-square&logo=githubpages&logoColor=white)](https://larisvitoria.github.io/fortaleza-healthcare-analysis/)
[![Python](https://img.shields.io/badge/Python-pandas%20%C2%B7%20geopandas-6E1A22?style=flat-square&logo=python&logoColor=white)](requirements.txt)
[![Vega-Lite](https://img.shields.io/badge/Vega--Lite-Altair-B3282D?style=flat-square)](https://vega.github.io/vega-lite/)
[![Dados](https://img.shields.io/badge/dados-Censo%202022%20%C2%B7%20CNES%20%C2%B7%20OSM-6B5F58?style=flat-square)](#fontes-de-dados)
[![Licença MIT](https://img.shields.io/badge/licen%C3%A7a-MIT-2B2220?style=flat-square)](LICENSE)

| 4.268 | 2,4 mi | 193 | 121 |
|:---:|:---:|:---:|:---:|
| setores censitários | habitantes | unidades de saúde | bairros |

<a href="https://larisvitoria.github.io/fortaleza-healthcare-analysis/">
  <img src="assets/painel.png" alt="Painel interativo: mapa de desassistência por setor censitário, barras por faixa de renda e ranking dos bairros mais desassistidos" width="720">
</a>

</div>

---

## Sobre o projeto

A análise estima o quão longe a população de Fortaleza está dos serviços públicos de saúde. Para cada setor censitário, calcula-se a distância até a UBS, a UPA e o hospital do SUS mais próximos, em linha reta e pela malha viária. Também se avalia a carga de cada unidade e como o acesso se distribui entre faixas de renda. O resultado é um painel interativo que permite explorar esses dados e simular o efeito de uma nova unidade de saúde.

**Pergunta central:** onde a rede de saúde do SUS deixa mais pessoas distantes ou sobrecarregadas, e quanto disso recai sobre quem tem menos renda?

O painel é dirigido a gestores da saúde municipal, conselhos de saúde, pesquisadores de saúde coletiva e urbanismo e moradores interessados em compreender o próprio entorno.

## Principais características

* **Acesso por setor censitário**: distância até a unidade mais próxima de cada nível de cuidado (UBS, UPA e hospital);
* **Linha reta e rede viária**: comparação entre a distância em linha reta e o percurso pela malha do OpenStreetMap, a pé para a UBS e de veículo para a UPA e o hospital;
* **Classes de desassistência**: cada setor é classificado como adequado, em desassistência moderada ou severa, com limiar mais rígido nos setores de menor renda;
* **Carga das unidades**: população para a qual cada unidade é a referência geográfica mais próxima;
* **Recorte por renda**: desigualdade de acesso entre faixas de renda, em salários mínimos;
* **Painel interativo e coordenado**: indicadores, mapa de setores, barras de renda, ranking de bairros, curvas de cobertura, dispersão de renda × carga e coordenadas paralelas, com seleção por nível de cuidado, base de distância, faixa de renda e bairro;
* **Território de uma unidade**: ao clicar em uma unidade no mapa, o painel destaca os setores dos quais ela é a mais próxima;
* **Simulação de nova unidade**: ao clicar em um ponto do mapa, o navegador recalcula quantas pessoas sairiam da desassistência, quem são elas por faixa de renda e quanto cairia a carga das unidades vizinhas;
* **Layout responsivo**: versões do painel para telas largas e estreitas;
* **Saídas prontas**: arquivos para o painel web e um GeoPackage para análise no QGIS.

## O que os dados mostram

O projeto parte de cinco hipóteses, formuladas no início do trabalho e verificadas com o painel. O detalhe de cada uma está na página [O que encontramos](https://larisvitoria.github.io/fortaleza-healthcare-analysis/achados.html).

| Hipótese | Resultado | Conclusão |
|---|---|---|
| H1 · Distância | Parcialmente sustentada | A falta de cobertura está mais na UPA do que na UBS ou no hospital: 26,7% da população está além do limiar moderado da UPA em linha reta, e 47,1% pelas vias |
| H2 · Carga | Parcialmente sustentada | Poucos hospitais concentram muita gente: o décimo mais carregado atende 29,1% da população |
| H3 · Renda | Não sustentada | Quem mora em setores de menor renda está mais longe do hospital, não da UBS. A UBS e a UPA ficam mais longe dos setores de renda mais alta |
| H4 · Bairros | Sustentada | Cada bairro falha de um jeito: nenhuma dimensão (distância ou carga, em cada nível) predomina como a pior |
| H5 · Nova unidade | Parcialmente sustentada | Uma nova unidade rende mais nos vazios de distância do que na sobrecarga isolada |

## Metodologia em resumo

<details>
<summary><strong>Ver as decisões de cada etapa</strong></summary>

<br>

| Etapa | Decisão |
|---|---|
| Unidade de análise | Setor censitário do Censo 2022, a partir do seu centroide (4.268 setores com população, 2.412.350 habitantes) |
| Unidades de saúde | CNES ativas e com atendimento SUS, em Fortaleza e num entorno de 5 km: UBS (tipos 01, 02 e 15), UPA e pronto-socorro (73, 20 e 21) e hospital (05 e 07). São 193 unidades: 143 UBS, 13 UPAs e 37 hospitais |
| Distância | Unidade mais próxima por árvore KD, em SIRGAS 2000 / UTM 24S; pela malha viária, caminho mais curto (Dijkstra) respeitando as mãos de direção |
| Carga | Soma da população dos setores que têm a unidade como a mais próxima, em linha reta. Não representa a capacidade da unidade |
| Renda | Rendimento nominal médio dos responsáveis no setor, em salários mínimos de 2022 (R$ 1.212), nas faixas "Até 2 SM", "De 2 a 5 SM" e "Mais de 5 SM" |
| Desassistência | Limiares moderado e severo: UBS 1.000 / 1.300 m; UPA 3.500 / 4.500 m; hospital 3.000 / 4.000 m. Nos setores com renda média de até 1 SM, os limiares são multiplicados por 0,8 |

Os limiares servem como referência de leitura e a justificativa está em [exploratory_analysis.ipynb](notebooks/exploratory_analysis.ipynb). O detalhe de cada etapa está em [preprocessing.ipynb](notebooks/preprocessing.ipynb) e na página [Metodologia](https://larisvitoria.github.io/fortaleza-healthcare-analysis/metodologia.html), que também lista o que o painel não mostra.

</details>

## Tecnologias

* **Pré-processamento e análise**: Python, com pandas, geopandas, shapely, pyproj, SciPy (árvore KD), OSMnx e NetworkX (rede viária) e Matplotlib;
* **Visualização**: Altair, que gera as especificações Vega-Lite exibidas no navegador com Vega, Vega-Lite e vega-embed;
* **Simulação no navegador**: JavaScript, com proj4js para converter coordenadas;
* **Páginas e estilo**: HTML e CSS sem framework, com as fontes Fraunces, IBM Plex Sans e IBM Plex Mono;
* **Publicação**: GitHub Pages, a partir da pasta `docs/`.

## Estrutura do repositório

<details>
<summary><strong>Ver a árvore de pastas e os notebooks</strong></summary>

```text
.
├── assets/              # Logo, captura do painel e imagem de pré-visualização social
├── data/
│   └── raw/             # Dados brutos (não versionados)
├── doc-files/           # Documentação do projeto (proposta, apresentação, brand kit e guia dos dados)
├── docs/                # Painel publicado no GitHub Pages
│   ├── data/            # Dados gerados pelo pré-processamento, lidos pela simulação
│   │   └── qgis/        # GeoPackage para análise no QGIS (cerca de 34 MB)
│   ├── css/             # Estilos: base.css (comum), index.css (painel) e leitura.css (textos)
│   ├── index.html       # Página do painel
│   ├── achados.html     # O que os dados mostram sobre cada hipótese
│   ├── metodologia.html # Tratamento dos dados, limiares e limitações
│   ├── js/
│   │   ├── index.js     # Lógica do painel (carga dos gráficos, controles, simulação)
│   │   └── simulacao.js # Simulação de nova unidade e território de cada unidade
│   └── specs/           # Especificações Vega-Lite do painel (telas largas e estreitas)
├── notebooks/           # Pré-processamento, análise exploratória e visualizações
└── requirements.txt
```

| Notebook | Função |
|---|---|
| [preprocessing.ipynb](notebooks/preprocessing.ipynb) | Lê os dados brutos e gera os arquivos finais em `docs/data/` |
| [exploratory_analysis.ipynb](notebooks/exploratory_analysis.ipynb) | Estatísticas descritivas, justificativa dos limiares e primeira leitura das hipóteses |
| [charts.ipynb](notebooks/charts.ipynb) | Monta o painel interativo e grava as especificações em `docs/specs/` |

</details>

## Como executar

### Apenas abrir o painel

O painel já vem gerado no repositório. Basta servir a pasta `docs/` com um servidor local (abrir o `index.html` direto no navegador não carrega as especificações):

```bash
cd docs
python3 -m http.server
```

Depois, acesse `http://localhost:8000`.

### Gerar tudo de novo

**1. Prepare o ambiente**

```bash
python -m venv venv
source venv/bin/activate
pip install -r requirements.txt
```

**2. Adicione os dados brutos** em `data/raw/`, com estes nomes:

<details>
<summary><strong>Ver a estrutura esperada de <code>data/raw/</code></strong></summary>

```text
data/raw/
├── cnes/
│   └── BR_estabelecimentos_de_saude.csv
├── ibge/
│   ├── BR_censo_2022_basico.csv
│   ├── BR_censo_2022_renda.csv
│   └── FORTALEZA_malha_setores_censitarios.geojson
└── iplanfor/
    ├── FORTALEZA_malha_bairros.geojson
    └── FORTALEZA_malha_regionais.geojson
```

</details>

Os dados brutos podem ser baixados [aqui](https://drive.google.com/drive/folders/18SR5y5f4VWW7mqXd6kwvelAaIBZW--1U?usp=sharing).

A rede viária (`data/raw/osm/`) é baixada automaticamente pelo OSMnx na primeira execução e reaproveitada nas seguintes.

**3. Execute os notebooks, nesta ordem:**

1. `notebooks/preprocessing.ipynb`
2. `notebooks/exploratory_analysis.ipynb`
3. `notebooks/charts.ipynb`

O notebook de visualizações lê os arquivos gerados em `docs/data/`.

**4. Abra o painel** como descrito em [Apenas abrir o painel](#apenas-abrir-o-painel).

## Fontes de dados

- **IBGE**: [Censo Demográfico 2022](https://www.ibge.gov.br/estatisticas/sociais/populacao/22838-censo-demografico-2022.html), agregados por setores censitários (população residente e rendimento nominal médio dos responsáveis), e [malha de setores censitários de Fortaleza](https://mapas.fortaleza.ce.gov.br/mapa/786/setores-censitarios-2022);
- **IPLANFOR**: malhas de [bairros](https://mapas.fortaleza.ce.gov.br/mapa/21/bairros-de-fortaleza) e de [secretarias executivas regionais](https://mapas.fortaleza.ce.gov.br/mapa/17/secretarias-executivas-regionais) de Fortaleza;
- **CNES/DATASUS**: [Cadastro Nacional de Estabelecimentos de Saúde](https://datasus.saude.gov.br/cnes), com o dicionário de dados;
- **OpenStreetMap**: malha viária, © [colaboradores do OpenStreetMap](https://www.openstreetmap.org/copyright), sob a licença ODbL, obtida com o [OSMnx](https://osmnx.readthedocs.io/).

## Documentação

* [Proposta do projeto](doc-files/proposta.pdf): documento orientativo com as intenções iniciais e objetivos gerais;
* [Apresentação do projeto](doc-files/apresentacao.pdf): slides da apresentação da proposta;
* [Brand kit](doc-files/brand-kit.pdf): identidade visual usada no painel;
* [Guia dos dados](doc-files/guia_dados.md): formato, colunas e uso dos arquivos gerados;
* [Painel interativo](https://larisvitoria.github.io/fortaleza-healthcare-analysis/): visualização publicada com GitHub Pages;
* [O que encontramos](https://larisvitoria.github.io/fortaleza-healthcare-analysis/achados.html): resultado de cada hipótese, com a evidência correspondente no painel;
* [Metodologia](https://larisvitoria.github.io/fortaleza-healthcare-analysis/metodologia.html): tratamento dos dados, limiares, simulação e limitações.

## Licença

Distribuído sob a licença MIT, descrita em [LICENSE](LICENSE).
