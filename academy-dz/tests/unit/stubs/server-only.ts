// Unit tests run server modules directly; the real "server-only" package only
// matters to the Next.js bundler (it fails the build if such a module reaches
// browser code).
export {};
