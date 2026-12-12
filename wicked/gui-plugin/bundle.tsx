import type { Component } from "solid-js";
import { Command, Plugin, SettingsPage, Style } from "@opencode/plugin/gui";
import { definition } from "./definition";
import { ModelHubPage, ROLES } from "./renderer";
import { MODEL_HUB_CSS } from "./style";
import { operatorMain } from "./operator-main";
import { OperatorPanel } from "./operator-panel";

const setup: Plugin.Setup<typeof definition> = (ctx) => {
  ctx.add(Style, MODEL_HUB_CSS);
  const Page: Component<{ target?: string }> = (props) => <ModelHubPage ctx={ctx} target={props.target} />;
  ctx.add(SettingsPage, {
    id: "wicked-model-hub",
    title: "Wicked Model Hub",
    entries: [
      { id: "wicked-model-hub", title: "Wicked Model Hub", keywords: "models providers agents routing local ollama lm studio" },
      ...ROLES.map((role) => ({
        id: "wicked-agent-" + role.id,
        title: role.title + " model",
        description: role.description,
        keywords: "agent model primary fallback",
      })),
    ],
    render: (input) => <Page target={input.target} />,
  });
  ctx.add(Command, () => ({
    id: "open-model-hub",
    title: "Open Wicked Model Hub",
    group: "Wicked Code",
    run: () => ctx.layout.settings("wicked-model-hub"),
  }));
  const OperatorPage: Component = () => <OperatorPanel ctx={ctx} />;
  ctx.add(SettingsPage, {
    id: "wicked-operator",
    title: "Wicked Operator",
    entries: [
      { id: "wicked-operator", title: "Wicked Operator", keywords: "workspace files commands build test operator" },
    ],
    render: () => <OperatorPage />,
  });
  ctx.add(Command, () => ({
    id: "open-operator",
    title: "Open Wicked Operator",
    group: "Wicked Code",
    run: () => ctx.layout.settings("wicked-operator"),
  }));
};

export default Plugin.define({ ...definition, setup, main: operatorMain });
