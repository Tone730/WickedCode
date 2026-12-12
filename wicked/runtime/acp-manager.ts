import { AcpAgentClient, type AcpClientOptions, type AcpInitializeResult, type AcpPromptResult } from "./acp-client";
import { launchApprovedAcpAgent, type AcpLaunchApproval, type AcpLaunchSpec, type AcpProcessHandle } from "./acp-stdio";

export interface ManagedAcpAgentInput {
  /** Stable catalog key, e.g. goose-agent or openhands-agent-sdk. */
  agentId: string;
  launch: AcpLaunchSpec;
  approval: AcpLaunchApproval;
  workspace: string;
}

export interface ManagedAcpAgentState {
  agentId: string;
  agentName?: string;
  agentVersion?: string;
  sessionId: string;
  workspace: string;
  protocolVersion: number;
  capabilities: AcpInitializeResult["capabilities"];
  status: "ready";
}

interface ManagedAcpAgent {
  state: ManagedAcpAgentState;
  client: AcpAgentClient;
  processHandle: AcpProcessHandle;
}

export interface AcpAgentManagerOptions extends Pick<AcpClientOptions, "requestTimeoutMs"> {
  onNotification?: (agentId: string, method: string, params: unknown) => void;
  spawnProcess?: Parameters<typeof launchApprovedAcpAgent>[2];
}

/**
 * Owns multiple local ACP companion processes and their sessions.
 * Launches are never inferred from catalog metadata: callers must pass the
 * exact command/args/cwd approval snapshot alongside the launch request.
 */
export class AcpAgentManager {
  private readonly agents = new Map<string, ManagedAcpAgent>();
  private readonly starting = new Set<string>();

  constructor(private readonly options: AcpAgentManagerOptions = {}) {}

  list(): ManagedAcpAgentState[] {
    return [...this.agents.values()].map(({ state }) => ({ ...state }));
  }

  async start(input: ManagedAcpAgentInput): Promise<ManagedAcpAgentState> {
    if (!/^[a-z0-9][a-z0-9._-]{0,95}$/i.test(input.agentId)) {
      throw new Error("ACP agent ID is invalid.");
    }
    if (!input.workspace || !(input.workspace.startsWith("/") || /^[A-Za-z]:[\\/]/.test(input.workspace))) {
      throw new Error("ACP session working directory must be absolute.");
    }
    if (this.agents.has(input.agentId) || this.starting.has(input.agentId)) {
      throw new Error("ACP agent is already running or starting.");
    }
    this.starting.add(input.agentId);
    let processHandle: AcpProcessHandle | undefined;
    let client: AcpAgentClient | undefined;
    try {
      processHandle = launchApprovedAcpAgent(input.launch, input.approval, this.options.spawnProcess);
      client = new AcpAgentClient(processHandle.transport, {
        requestTimeoutMs: this.options.requestTimeoutMs,
        onNotification: (method, params) => this.options.onNotification?.(input.agentId, method, params),
      });
      const initialized = await client.initialize();
      const session = await client.newSession(input.workspace);
      const state: ManagedAcpAgentState = {
        agentId: input.agentId,
        ...(initialized.info?.name ? { agentName: initialized.info.name } : {}),
        ...(initialized.info?.version ? { agentVersion: initialized.info.version } : {}),
        sessionId: session.sessionId,
        workspace: input.workspace,
        protocolVersion: initialized.protocolVersion,
        capabilities: initialized.capabilities,
        status: "ready",
      };
      this.agents.set(input.agentId, { state, client, processHandle });
      return { ...state };
    } catch (error) {
      client?.close();
      processHandle?.terminate();
      throw error;
    } finally {
      this.starting.delete(input.agentId);
    }
  }

  async prompt(agentId: string, text: string): Promise<AcpPromptResult> {
    const agent = this.requireAgent(agentId);
    return agent.client.prompt(text);
  }

  async cancel(agentId: string): Promise<void> {
    const agent = this.requireAgent(agentId);
    await agent.client.cancel();
  }

  async stop(agentId: string): Promise<void> {
    const agent = this.agents.get(agentId);
    if (!agent) return;
    this.agents.delete(agentId);
    try {
      await agent.client.closeSession();
    } finally {
      agent.client.close();
      agent.processHandle.terminate();
    }
  }

  async stopAll(): Promise<void> {
    await Promise.all([...this.agents.keys()].map((agentId) => this.stop(agentId)));
  }

  private requireAgent(agentId: string): ManagedAcpAgent {
    const agent = this.agents.get(agentId);
    if (!agent) throw new Error(`ACP agent is not running: ${agentId}`);
    return agent;
  }
}
