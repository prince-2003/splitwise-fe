# Splitr

A free, offline-first expense splitter for trips, flatmates and shared bills, in rupees.

**Use it: https://splitr-gray.vercel.app**

## What it does

- Split equally, by exact amount, percent or shares
- Settle up with fewer payments, with a UPI QR code for the person you owe
- Add expenses with no signal; they sync when you are back online
- Sign in without a password: passkey, email code, device approval or QR code
- Shared kitty, monthly bills, PDF statements and spreadsheet export
- Installs to your phone as an app (PWA)

Splitr never holds or moves money.

## Run it locally

Needs Node 22 or newer and the [API](https://github.com/prince-2003/splitr-be).

```sh
npm install
cp .env.example .env.local   # set VITE_API_URL
npm run dev
```

| Command | What it does |
|---|---|
| `npm test` | Run the tests |
| `npm run lint` | Lint |
| `npm run build` | Type check and build |

Built with React, TypeScript, Vite, Tailwind, Zustand and TanStack Query. More in [docs/FEATURES-AND-ARCHITECTURE.md](docs/FEATURES-AND-ARCHITECTURE.md).

## Support

Email [prince.work.1721@gmail.com](mailto:prince.work.1721@gmail.com).
