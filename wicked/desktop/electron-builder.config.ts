import path from "node:path"
import { fileURLToPath } from "node:url"
import upstream from "../../upstream/opencode/packages/desktop/electron-builder.config"

const version = process.env.OPENCODE_VERSION ?? "0.1.0"

export default {
  ...upstream,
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
  },
}
