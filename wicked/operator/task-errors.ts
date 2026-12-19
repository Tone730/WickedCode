/** Signals that a host-owned native approval was declined or is still required. */
export class TaskOperationApprovalRequiredError extends Error {
  constructor(message = "A fresh native approval is required before this operation can run.") {
    super(message);
    this.name = "TaskOperationApprovalRequiredError";
  }
}
