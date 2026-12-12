import { Plugin } from "@opencode/plugin/gui";
import definition from "./index";
import setup from "./renderer";

// OpenCode expects one GUI bundle whose default export combines declarations and window setup.
export default Plugin.define({ ...definition, setup });
