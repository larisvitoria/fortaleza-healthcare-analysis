<div align="center">

<img src="assets/logo-ufc.svg" alt="Universidade Federal do Ceará" height="80">

# Acesso à Saúde em Fortaleza

## **Quem está longe do cuidado? Acesso a UBS, UPAs e hospitais em Fortaleza.**

**Graduação — Visualização de Dados (CK0266) · 2026.2**

Departamento de Computação · Prof.ª Dr.ª Emanuele Marques Rodrigues Santos

Alunas: Larissa Vitória Santos Menezes (553875) e Maria Cecília Alves Castro (553577)

</div>

---

## Sobre o projeto

A análise estima o quão longe a população de Fortaleza está dos serviços públicos de saúde. Para cada setor censitário, calcula-se a distância até a UBS, a UPA e o hospital do SUS mais próximos, em linha reta e pela malha viária. Também se avalia a carga de cada unidade e como o acesso se distribui entre faixas de renda. O resultado é um painel interativo que permite explorar esses dados.

## Principais características

* **Acesso por setor censitário**: distância até a unidade mais próxima de cada tipo;
* **Linha reta e rede viária**: comparação usando dados do OpenStreetMap;
* **Carga das unidades**: estimativa da população atendida por unidade;
* **Recorte por renda**: desigualdade de acesso entre faixas de renda;
* **Painel interativo**: mapa, curvas de cobertura, ranking de bairros e coordenadas paralelas, com filtros por nível de cuidado e base de distância;
* **Saídas prontas**: arquivos para o painel web e para análise no QGIS.

## Estrutura do repositório

```text
.
├── assets/          # Imagens e logos
├── data/
│   └── raw/         # Dados brutos
├── doc-files/       # Documentação do projeto (proposta, apresentação e guia dos dados)
├── docs/            # Painel publicado e dados gerados
│   ├── data/        # Dados gerados pelo pré-processamento
│   ├── index.html   # Página do painel
│   └── specs/       # Especificações Vega-Lite do painel
├── notebooks/       # Pré-processamento, análise exploratória e visualizações
└── requirements.txt
```

| Notebook | Função |
|---|---|
| [preprocessing.ipynb](notebooks/preprocessing.ipynb) | Lê os dados brutos e gera os arquivos finais |
| [exploratory_analysis.ipynb](notebooks/exploratory_analysis.ipynb) | Estatísticas descritivas e justificativa dos limiares |
| [charts.ipynb](notebooks/charts.ipynb) | Monta o painel interativo e grava as especificações em `docs/specs/` |

## Como executar

**1. Prepare o ambiente**

```bash
python -m venv venv
source venv/bin/activate
pip install -r requirements.txt
```

**2. Adicione os dados brutos** em `data/raw/`. As fontes e os caminhos esperados estão descritos no início do notebook de pré-processamento.

**3. Execute os notebooks, nesta ordem:**

1. `notebooks/preprocessing.ipynb`
2. `notebooks/exploratory_analysis.ipynb`
3. `notebooks/charts.ipynb`

O notebook de visualizações lê os arquivos gerados em `docs/data/`.

**4. Abra o painel** a partir da pasta `docs/`, com um servidor local (abrir o `index.html` direto no navegador não carrega as especificações):

```bash
cd docs
python3 -m http.server
```

Depois, acesse `http://localhost:8000`.

## Fontes de dados

- **IBGE**: setores censitários e população (Censo 2022);
- **IPLANFOR**: bairros e indicadores socioeconômicos;
- **CNES/DATASUS**: estabelecimentos de saúde;
- **OpenStreetMap**: malha viária.

## Documentação

* [Proposta do projeto](doc-files/proposta.pdf): documento orientativo com as intenções iniciais e objetivos gerais;
* [Apresentação do projeto](doc-files/apresentacao.pdf): slides da apresentação da proposta;
* [Guia dos dados](doc-files/guia_dados.md): formato e uso dos arquivos gerados;
* [Painel interativo](docs/index.html): visualização publicada com GitHub Pages.

## Licença

Distribuído sob a licença descrita em [LICENSE](LICENSE).
