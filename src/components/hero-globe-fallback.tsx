/** Static stand-in for the hero globe (no WebGL, and while the globe chunk loads): the dot-grid world in a disc. */
export function GlobeFallback() {
  return <div className="prd-globe__fallback" aria-hidden="true" />;
}
