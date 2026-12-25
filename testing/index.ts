// The stubs are read as sources in this repository, compiled once installed
const extension = import.meta.url.endsWith(".ts") ? "ts" : "js";

// The stub of the phone's store, to spread in AppCore's installStubs() (module name => file URL)
export const stubs: Record<string, string> = {
  "expo-iap": new URL(`./stubs/expo-iap.${extension}`, import.meta.url).href,
};
