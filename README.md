# Peta Riset Dunia (World Research Map)

Tanya riset dunia dalam Bahasa Indonesia atau English, dan dapatkan jawaban berupa peta, grafik, dan kartu interaktif dari data OpenAlex. Built with [OpenUI](https://openui.com) for the **Burn The Chat** buildathon.

**Track: Application**

> Work in progress: this README is finished in step 6.

## Setup

Needs Node.js 20 or newer.

```bash
git clone https://github.com/novitakomalasari09-glitch/peta-riset-dunia.git
cd peta-riset-dunia
npm install
cp .env.example .env     # then open .env and add your keys
npm run dev              # open http://localhost:3000
```

### Keys (in `.env`, never committed)

| Variable | What it is |
| --- | --- |
| `THESYS_API_KEY` | OpenUI Gateway key (free plan models). Get it: `npx @openuidev/cli@latest generate-api-key` |
| `OPENAI_BASE_URL`, `OPENAI_API_KEY`, `OPENAI_MODEL` | Optional fallback, e.g. Nebius Token Factory. If `OPENAI_API_KEY` is set it is used instead of OpenUI Gateway |
| `OPENALEX_API_KEY` | Free OpenAlex key (used from step 2) |

Nebius example: `OPENAI_BASE_URL=https://api.tokenfactory.nebius.com/v1/`, `OPENAI_MODEL=deepseek-ai/DeepSeek-V4.1-Flash-1017`.

## Data

Data from [OpenAlex](https://openalex.org) (CC0).

Made by Novita Komalasari & team.

## OpenUI agent guide

For coding agents, see [AGENTS.md](AGENTS.md).
