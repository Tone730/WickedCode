# Media Studio local render execution

Media Studio now has an execution path for the reviewed timeline render plan.

## How it works

1. Build and validate the timeline in Media Studio.
2. Review the generated FFmpeg argument preview, source paths, and output path.
3. Select **Render timeline locally**.
4. Wicked Code submits the executable and argument array to Wicked Operator. It does not construct a shell command or interpolate arguments into a shell.
5. Operator resolves the executable, applies the existing command policy, and requests native host approval when required.
6. Media Studio displays the command result and exit status.

The default output is `final.mp4` in the selected workspace root so the destination directory already exists. If you choose a nested output path, create its parent directory in the workspace first.

## Scope and limitations

- Rendering is local; no upload, publication, or external sharing occurs.
- The preview remains visible before execution.
- A denied command, declined approval, cancellation, missing FFmpeg installation, invalid media source, or non-zero FFmpeg exit is reported as a failure.
- FFmpeg must be installed and discoverable by Wicked Operator.
- This execution path runs the timeline's generated render plan as one FFmpeg invocation. It does not yet provide a multi-job render queue.
- Use workspace-relative source and output paths. Operator confines the working directory to the selected workspace.


## Automatic post-render inspection

After FFmpeg exits successfully, Media Studio submits the generated read-only FFprobe inspection plan through Wicked Operator. Operator may show a second approval prompt because this is a separate process invocation.

The FFprobe JSON is parsed by the shared media quality-report parser and assessed against the timeline duration (with a tolerance of the greater of two seconds or five percent) and whether the timeline contains audio clips. Missing video, invalid duration, duration mismatch, or missing required audio are reported as quality failures; non-blocking metadata issues remain warnings. A failed or declined inspection does not undo the completed render, and the UI clearly reports that inspection did not complete.


## Persistent render history

Media Studio stores the latest 100 render attempts in its global plugin store. Each entry records the workspace-relative output path, timestamp, timeline duration, render outcome, quality-inspection outcome, and a short diagnostic summary. Failed FFmpeg attempts and successful renders whose FFprobe inspection was declined, failed, or unavailable are recorded distinctly.

The Recent Renders panel displays these records across app sessions. Use **Clear render history** to remove the saved entries. Clearing history does not delete exported media files. The history is a lightweight local record, not a backup of the rendered output or source assets.


## Export availability audit

The Recent Renders panel includes **Check exported files**. It checks completed records against the selected workspace using Operator's workspace-confined directory listing, then labels each file as available, missing, or not checked. A directory access error is reported as not checked rather than incorrectly declaring the export missing. This is a metadata check only: it does not open, modify, delete, or recreate exports. The audit checks the output path relative to the currently selected workspace, so use the same workspace where the render was created.


## Timeline source-file audit

The saved-project controls include **Check source files** for the currently open timeline. The audit checks each unique source path against the selected workspace, groups checks by parent directory, and reports available, missing, and inaccessible/not-checked files. It is read-only: it does not rewrite timeline paths, move files, or alter saved projects. Reopen the project in the workspace where its media was stored before treating missing-file results as definitive. The audit reports missing paths so they can be relinked manually in the timeline; automatic relinking is not yet performed.


## Relinking a missing timeline source

Each timeline clip now has a **Relink source** action. It opens the workspace media browser and waits for the user to choose a replacement file. The replacement is applied only to that clip; other clips that reference the same missing path are not changed automatically. Clip identity, track assignment, timeline position, source offset, duration, fades, transitions, gain, and automation remain intact.

Relinking changes the timeline project data only. It does not move, copy, rename, transcode, or delete media files. The selected replacement must already exist in the active Operator workspace. The user can repeat the operation for other clips that need recovery. The source-audit and relinking controls do not infer matches or silently rewrite paths.
