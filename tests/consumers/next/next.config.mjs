// The consumer runs from a temp dir: pin the project root so Next does not look for lockfiles above it.
const config = { turbopack: { root: import.meta.dirname } }

export default config
