import { Plugin } from "@opencode/plugin/gui";
import definition from "../gui-plugin";
import setup from "../gui-plugin/renderer";

// OpenCode's plugin host expects one CommonJS bundle whose default export is
// Plugin.define({ ...declarations, setup }). The build script emits that shape.
export default Plugin.define({ ...definition, setup });
