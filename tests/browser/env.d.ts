// Ambient types for the browser suite (tests/browser). Vite serves `?url` imports as the asset's URL;
// vite/client is not in tsconfig's `types`, so declare only what the suite uses.
declare module '*?url' {
  const url: string
  export default url
}
