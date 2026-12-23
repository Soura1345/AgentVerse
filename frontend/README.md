This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## Offline browser regression tests

Use Node 26.15.0 and Python 3.14.3. From the repository root, prepare
`backend/.venv` if needed and run the tests.

```sh
python3.14 -m venv backend/.venv
backend/.venv/bin/python -m pip install -r backend/requirements.txt -c backend/requirements.lock
cd frontend
npm ci
npx playwright install --only-shell chromium
npm run test:browser
```

Playwright starts `npm run dev` on loopback port 3001 and a temporary
SQLite API on 8017. Leave both ports free. The guest filters and searches
the catalog. A demo buyer uploads synthetic CSV data, funds simulated
escrow, reviews the automatic analysis and releases payment. A fresh
browser context uses the original saved-order format to reopen the task
and verify its full ID, status and result. No live wallet or Gemini key
is needed.
