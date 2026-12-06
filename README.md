# UTFgo

O UTFgo conecta membros da comunidade acadêmica que desejam oferecer caronas a passageiros que precisam delas para ir ou voltar do campus. A plataforma opera com uma carteira digital de fichas pré-pagas (R$ 2,00 por reserva, via Pix ou Cartão de Crédito), garantindo a reserva de vagas com tolerância de cancelamento e fluxo de moderação de assiduidade.

## 👥 Autores

- **Daniel Farias Lima** - [@daniel0051](https://github.com/daniel0051)
- **Giovana Cassias** - [@giovanacassias](https://github.com/giovanacassias)
- **Eduardo Padilha** - [@eduardo-padilha-dev](https://github.com/eduardo-padilha-dev)

---

## 📄 Documentação

- [Especificação de Requisitos (PRD)](docs/prd.md)
- [Arquitetura do Sistema](docs/architecture.md)
- [Checklist e Ficha da Disciplina](docs/checklist.md)
- [Protótipo no Figma](https://www.figma.com/design/2eDxEEIwGE3I8OCTHEuSPO/UTFgo?node-id=51-13&t=OG9kNcVDpsLUrVRU-1)

---

## Stack

- Angular standalone com Signals e RxJS
- Tailwind CSS e [tokens de design](docs/design-tokens.md)
- Supabase Auth para sessão e Supabase Postgres/PostgREST para dados e políticas de acesso
- Angular Service Worker para instalação como PWA e abertura da interface offline
- Vitest e ESLint para testes e lint

## Em produção

[Abrir o UTFgo no Render](https://utfgo.onrender.com/)

Com internet, abra o app no navegador do celular e use a opção de instalação. Depois do primeiro acesso, o service worker permite reabrir a interface sem conexão. As ações que consultam ou alteram dados no servidor precisam de internet.

## Execução local

Com Node.js 24 e npm, rode na raiz do repositório:

```bash
npm ci
npm run dev
```

Abra [http://localhost:4200](http://localhost:4200/). O frontend usa Supabase para autenticação e dados. Os comandos `npm run build`, `npm test` e `npm run lint` também rodam a partir da raiz do monorepo.
