import * as vscode from 'vscode';
import simpleGit, { SimpleGit } from 'simple-git';

export function activate(context: vscode.ExtensionContext) {
    const provider = new GitFlowViewProvider(context.extensionUri);

    context.subscriptions.push(
        vscode.window.registerWebviewViewProvider(GitFlowViewProvider.viewType, provider)
    );

    let disposable = vscode.commands.registerCommand('antigravityGitFlow.focusView', () => {
        vscode.commands.executeCommand(`${GitFlowViewProvider.viewType}.focus`);
    });

    context.subscriptions.push(disposable);
}

class GitFlowViewProvider implements vscode.WebviewViewProvider {
    public static readonly viewType = 'antigravityGitFlow.sidebarView';
    
    private _view?: vscode.WebviewView;
    private git: SimpleGit | undefined;

    constructor(private readonly _extensionUri: vscode.Uri) { }

    public resolveWebviewView(
        webviewView: vscode.WebviewView,
        context: vscode.WebviewViewResolveContext,
        _token: vscode.CancellationToken,
    ) {
        this._view = webviewView;

        webviewView.webview.options = {
            enableScripts: true,
            localResourceRoots: [this._extensionUri]
        };

        webviewView.webview.html = this._getHtmlForWebview(webviewView.webview);

        webviewView.webview.onDidReceiveMessage(async (message) => {
            switch (message.command) {
                case 'refreshBranches':
                    await this._refreshBranches();
                    return;
                case 'executeGitFlow':
                    await this._executeGitFlow(message.branch, message.commitMessage);
                    return;
                case 'initGitRepo':
                    await this._initGitRepo(message.remoteUrl);
                    return;
            }
        });

        this._initializeGit();
    }

    private _initializeGit() {
        const workspaceFolders = vscode.workspace.workspaceFolders;
        if (workspaceFolders && workspaceFolders.length > 0) {
            this.git = simpleGit(workspaceFolders[0].uri.fsPath);
        } else {
            vscode.window.showErrorMessage('No workspace folder open. Git Flow requires an open workspace.');
        }
    }

    private async _refreshBranches() {
        if (!this.git) {
            this._initializeGit();
            if (!this.git) return;
        }

        if (!this._view) return;

        try {
            const isRepo = await this.git.checkIsRepo();
            if (!isRepo) {
                this._view.webview.postMessage({ command: 'notARepo' });
                return;
            }

            const branchSummary = await this.git.branchLocal();
            const branches = branchSummary.all;
            const currentBranch = branchSummary.current;
            this._view.webview.postMessage({ command: 'updateBranches', branches, currentBranch });
        } catch (error: any) {
            vscode.window.showErrorMessage(`Failed to fetch branches: ${error.message}`);
        }
    }

    private async _initGitRepo(remoteUrl: string) {
        if (!this.git) return;
        try {
            await this.git.init();
            if (remoteUrl && remoteUrl.trim() !== '') {
                await this.git.addRemote('origin', remoteUrl.trim());
            }
            vscode.window.showInformationMessage('Git repository initialized successfully.');
            await this._refreshBranches();
        } catch (error: any) {
            vscode.window.showErrorMessage(`Failed to initialize git repo: ${error.message}`);
        }
    }

    private async _executeGitFlow(branch: string, commitMessage: string) {
        if (!this.git || !this._view) return;

        if (!commitMessage || commitMessage.trim() === '') {
            vscode.window.showErrorMessage('Commit message cannot be empty.');
            return;
        }

        if (!branch) {
            vscode.window.showErrorMessage('Please select a branch (if it is empty, make your first commit directly or type "main" to create it).');
            return;
        }

        vscode.window.withProgress({
            location: vscode.ProgressLocation.Notification,
            title: "Executing Git Flow...",
            cancellable: false
        }, async (progress) => {
            try {
                // Checkout or create branch
                progress.report({ message: `Switching to branch ${branch}...` });
                const branchSummary = await this.git!.branchLocal();
                if (!branchSummary.all.includes(branch)) {
                    const log = await this.git!.log().catch(() => null);
                    if (!log) {
                        // Empty repo (no commits yet). First commit creates the default branch.
                    } else {
                        await this.git!.checkoutLocalBranch(branch);
                    }
                } else {
                    await this.git!.checkout(branch);
                }

                // Add all
                progress.report({ message: 'Adding all changes...' });
                await this.git!.add('.');

                // Commit
                progress.report({ message: 'Committing changes...' });
                await this.git!.commit(commitMessage);

                // Rename branch to ensure we don't accidentally get 'master' when 'main' is desired
                await this.git!.branch(['-M', branch]);

                // Push
                progress.report({ message: `Pushing to origin ${branch}...` });
                await this.git!.push(['-u', 'origin', branch]);

                vscode.window.showInformationMessage('Git flow executed successfully! (Add, Commit, Push)');
                
                this._view!.webview.postMessage({ command: 'flowSuccess' });

            } catch (error: any) {
                vscode.window.showErrorMessage(`Git Flow Error: ${error.message}`);
            }
        });
    }

    private _getHtmlForWebview(webview: vscode.Webview) {
        return `<!DOCTYPE html>
            <html lang="en">
            <head>
                <meta charset="UTF-8">
                <meta name="viewport" content="width=device-width, initial-scale=1.0">
                <title>Git Flow</title>
                <style>
                    body {
                        font-family: var(--vscode-font-family);
                        color: var(--vscode-editor-foreground);
                        background-color: var(--vscode-editor-background);
                        padding: 10px;
                        display: flex;
                        flex-direction: column;
                        gap: 15px;
                    }
                    .form-group { display: flex; flex-direction: column; gap: 5px; }
                    label { font-weight: bold; font-size: 0.9em; }
                    select, textarea, input {
                        width: 100%;
                        padding: 6px;
                        box-sizing: border-box;
                        background-color: var(--vscode-input-background);
                        color: var(--vscode-input-foreground);
                        border: 1px solid var(--vscode-input-border);
                        border-radius: 4px;
                        font-size: 0.9em;
                    }
                    select:focus, textarea:focus, input:focus {
                        outline: 1px solid var(--vscode-focusBorder);
                        border-color: var(--vscode-focusBorder);
                    }
                    button {
                        background-color: var(--vscode-button-background);
                        color: var(--vscode-button-foreground);
                        border: none;
                        padding: 8px 12px;
                        cursor: pointer;
                        border-radius: 4px;
                        font-weight: bold;
                        text-align: center;
                        font-size: 0.9em;
                        width: 100%;
                    }
                    button:hover { background-color: var(--vscode-button-hoverBackground); }
                    button:disabled { opacity: 0.5; cursor: not-allowed; }
                </style>
            </head>
            <body>
                <div id="init-repo-section" style="display: none;" class="form-group">
                    <p style="font-size: 0.9em; margin-top: 0;">This project is not a Git repository.</p>
                    <div class="form-group" style="margin-bottom: 10px;">
                        <label for="remote-url">Remote Origin URL (Optional)</label>
                        <input type="text" id="remote-url" placeholder="https://github.com/user/repo.git">
                    </div>
                    <button id="init-btn">Initialize Git</button>
                </div>

                <div id="git-flow-section" style="display: none;">
                    <div class="form-group" style="margin-bottom: 15px;">
                        <label for="branch-select">Target Branch</label>
                        <div style="display: flex; gap: 5px;">
                            <select id="branch-select" style="flex: 1;">
                                <option value="">Loading...</option>
                            </select>
                            <input type="text" id="new-branch" placeholder="e.g. main" style="display: none; flex: 1;" />
                            <button id="refresh-btn" type="button" style="width: auto; padding: 6px 10px;">↻</button>
                        </div>
                    </div>

                    <div class="form-group" style="margin-bottom: 15px;">
                        <label for="commit-message">Commit Message</label>
                        <textarea id="commit-message" rows="3" placeholder="Enter commit message..."></textarea>
                    </div>

                    <button id="execute-btn">Commit & Push</button>
                </div>

                <script>
                    const vscode = acquireVsCodeApi();
                    
                    const initSection = document.getElementById('init-repo-section');
                    const gitFlowSection = document.getElementById('git-flow-section');

                    const branchSelect = document.getElementById('branch-select');
                    const newBranchInput = document.getElementById('new-branch');
                    const commitMessage = document.getElementById('commit-message');
                    const executeBtn = document.getElementById('execute-btn');
                    const refreshBtn = document.getElementById('refresh-btn');

                    const remoteUrlInput = document.getElementById('remote-url');
                    const initBtn = document.getElementById('init-btn');

                    vscode.postMessage({ command: 'refreshBranches' });

                    refreshBtn.addEventListener('click', () => {
                        vscode.postMessage({ command: 'refreshBranches' });
                        branchSelect.innerHTML = '<option value="">Loading...</option>';
                    });

                    initBtn.addEventListener('click', () => {
                        const url = remoteUrlInput.value;
                        initBtn.disabled = true;
                        initBtn.textContent = 'Initializing...';
                        vscode.postMessage({ command: 'initGitRepo', remoteUrl: url });
                    });

                    executeBtn.addEventListener('click', () => {
                        let branch = branchSelect.value;
                        if (branchSelect.style.display === 'none') {
                            branch = newBranchInput.value;
                        }
                        
                        const message = commitMessage.value;
                        
                        if (!branch) {
                            alert('Please select or type a branch name.');
                            return;
                        }
                        if (!message.trim()) {
                            alert('Please enter a commit message.');
                            return;
                        }

                        executeBtn.disabled = true;
                        executeBtn.textContent = 'Executing...';
                        
                        vscode.postMessage({
                            command: 'executeGitFlow',
                            branch: branch,
                            commitMessage: message
                        });
                    });

                    window.addEventListener('message', event => {
                        const message = event.data;
                        switch (message.command) {
                            case 'notARepo':
                                gitFlowSection.style.display = 'none';
                                initSection.style.display = 'block';
                                break;
                            case 'updateBranches':
                                initSection.style.display = 'none';
                                gitFlowSection.style.display = 'block';
                                branchSelect.innerHTML = '';
                                
                                if (message.branches.length === 0) {
                                    // Empty repository
                                    branchSelect.style.display = 'none';
                                    newBranchInput.style.display = 'block';
                                    newBranchInput.value = 'main';
                                    return;
                                }

                                branchSelect.style.display = 'block';
                                newBranchInput.style.display = 'none';

                                message.branches.forEach(branch => {
                                    const option = document.createElement('option');
                                    option.value = branch;
                                    option.textContent = branch;
                                    if (branch === message.currentBranch) {
                                        option.selected = true;
                                        option.textContent = branch + ' (current)';
                                    }
                                    branchSelect.appendChild(option);
                                });
                                break;
                            case 'flowSuccess':
                                executeBtn.disabled = false;
                                executeBtn.textContent = 'Commit & Push';
                                commitMessage.value = '';
                                vscode.postMessage({ command: 'refreshBranches' });
                                break;
                        }
                    });
                </script>
            </body>
            </html>`;
    }
}

export function deactivate() {}
