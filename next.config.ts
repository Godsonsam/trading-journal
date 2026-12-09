import type { NextConfig } from 'next';

// Static export: `npm run build` writes plain HTML/JS/CSS to the `out` folder. No server is needed.
// NEXT_PUBLIC_BASE_PATH is set by the deploy workflow when the app is hosted under a sub-address
// such as https://name.github.io/repo-name/ . It is empty when hosted at the root.
const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? '';

const config: NextConfig = {
  output: 'export',
  basePath,
};

export default config;
