import path from "node:path"
import { fileURLToPath } from "node:url"
import upstream from "../../upstream/opencode/packages/desktop/electron-builder.config"

const version = process.env.OPENCODE_VERSION ?? "0.1.0"

export default {
  ...upstream,
  extraResources: [
    ...(upstream.extraResources ?? []),
    {
      from: path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../offline-payload/runtime/win-x64"),
      to: "wicked-code/runtime/win-x64",
      filter: ["**/*"],
    },
    {
      from: path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../offline-payload/runtime/win-x64-vulkan"),
      to: "wicked-code/runtime/win-x64-vulkan",
      filter: ["**/*"],
    },
    {
      from: path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../offline-payload/models"),
      to: "wicked-code/models",
      // Bundle three verified Apache-2.0 GGUFs so coding, lightweight reasoning, and evaluator roles work offline on first launch.
      filter: [
        "qwen2.5-coder-1.5b-instruct-q4_k_m.gguf",
        "smollm2-1.7b-instruct-q4_k_m.gguf",
        "qwen2.5-0.5b-instruct-q4_k_m.gguf",
      ],
    },
    {
      from: path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../offline-payload/licenses"),
      to: "wicked-code/licenses",
      filter: ["*.txt"],
    },
    {
      from: path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../plugin"),
      to: "wicked-code/plugins/wicked-code",
      filter: ["package.json", "README.md", "dist/**/*", "node_modules/effect/**/*"],
    },
    {
      from: path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../plugin/agents"),
      to: "wicked-code/agents",
      filter: ["*.md"],
    },
  ],
  appId: "com.wickedcode.desktop",
  productName: "Wicked Code",
  artifactName: "WickedCode-${version}-${arch}.${ext}",
  extraMetadata: {
    ...upstream.extraMetadata,
    productName: "Wicked Code",
    version,
  },
  protocols: {
    name: "Wicked Code",
    schemes: ["wickedcode"],
  },
  // Do not inherit OpenCode's update service. Wicked Code must not silently
  // check or download updates from another product's release channel.
  publish: [],
  win: {
    ...upstream.win,
    target: ["nsis"],
  },
  nsis: {
    ...upstream.nsis,
    oneClick: false,
    perMachine: false,
    allowToChangeInstallationDirectory: true,
    // The offline model payload exceeds classic NSIS' 2 GiB archive limit.
    // Pin the Electron-Builder-compatible NSISBI toolset and its SHA-512 checksum.
    customNsisBinary: {
      url: "https://github.com/SoundSafari/NSISBI-ElectronBuilder/releases/download/1.0.0/nsisbi-electronbuilder-3.10.3.7z",
      checksum: "WRmZUsACjIc2s7bvsFGFRofK31hfS7riPlcfI1V9uFB2Q8s7tidgI/9U16+X0I9X2ZhNxi8N7Z3gKvm6ojvLvg==",
    },
  },
}
