"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.activate = activate;
exports.deactivate = deactivate;
const vscode = __importStar(require("vscode"));
const simple_git_1 = __importDefault(require("simple-git"));
function activate(context) {
    let disposable = vscode.commands.registerCommand('antigravityGitFlow.openPanel', () => {
        GitFlowPanel.createOrShow(context.extensionUri);
    });
    context.subscriptions.push(disposable);
}
class GitFlowPanel {
    static createOrShow(extensionUri) {
        const column = vscode.window.activeTextEditor
            ? vscode.window.activeTextEditor.viewColumn
            : undefined;
        if (GitFlowPanel.currentPanel) {
            GitFlowPanel.currentPanel._panel.reveal(column);
            return;
        }
        const panel = vscode.window.createWebviewPanel(GitFlowPanel.viewType, 'Git Flow', column || vscode.ViewColumn.One, {
            enableScripts: true,
            localResourceRoots: [vscode.Uri.joinPath(extensionUri, 'media')]
        });
        GitFlowPanel.currentPanel = new GitFlowPanel(panel, extensionUri);
    }
    constructor(panel, extensionUri) {
        this._disposables = [];
        this._panel = panel;
        this._extensionUri = extensionUri;
        this._update();
        this._panel.onDidDispose(() => this.dispose(), null, this._disposables);
        this._panel.webview.onDidReceiveMessage(async (message) => {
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
        }, null, this._disposables);
        const workspaceFolders = vscode.workspace.workspaceFolders;
        if (workspaceFolders && workspaceFolders.length > 0) {
            this.git = (0, simple_git_1.default)(workspaceFolders[0].uri.fsPath);
        }
        else {
            vscode.window.showErrorMessage('No workspace folder open. Git Flow requires an open workspace.');
        }
    }
    async _refreshBranches() {
        if (!this.git) {
            vscode.window.showErrorMessage('Git is not initialized for this workspace.');
            return;
        }
        try {
            const isRepo = await this.git.checkIsRepo();
            if (!isRepo) {
                this._panel.webview.postMessage({ command: 'notARepo' });
                return;
            }
            const branchSummary = await this.git.branchLocal();
            const branches = branchSummary.all;
            const currentBranch = branchSummary.current;
            this._panel.webview.postMessage({ command: 'updateBranches', branches, currentBranch });
        }
        catch (error) {
            vscode.window.showErrorMessage(`Failed to fetch branches: ${error.message}`);
        }
    }
    async _initGitRepo(remoteUrl) {
        if (!this.git)
            return;
        try {
            await this.git.init();
            if (remoteUrl && remoteUrl.trim() !== '') {
                await this.git.addRemote('origin', remoteUrl.trim());
            }
            vscode.window.showInformationMessage('Git repository initialized successfully.');
            await this._refreshBranches();
        }
        catch (error) {
            vscode.window.showErrorMessage(`Failed to initialize git repo: ${error.message}`);
        }
    }
    async _executeGitFlow(branch, commitMessage) {
        if (!this.git)
            return;
        if (!commitMessage || commitMessage.trim() === '') {
            vscode.window.showErrorMessage('Commit message cannot be empty.');
            return;
        }
        if (!branch) {
            // It could be a brand new repo with no branches yet. If there are no branches, git needs to make the first commit
            // before branches appear.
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
                const branchSummary = await this.git.branchLocal();
                if (!branchSummary.all.includes(branch)) {
                    // Branch doesn't exist, we might be in an empty repo
                    const log = await this.git.log().catch(() => null);
                    if (!log) {
                        // Empty repo (no commits yet). First commit creates the default branch.
                        // We will just commit, and branch might automatically be created.
                    }
                    else {
                        await this.git.checkoutLocalBranch(branch);
                    }
                }
                else {
                    await this.git.checkout(branch);
                }
                // Add all
                progress.report({ message: 'Adding all changes...' });
                await this.git.add('.');
                // Commit
                progress.report({ message: 'Committing changes...' });
                await this.git.commit(commitMessage);
                // Rename branch to ensure we don't accidentally get 'master' when 'main' is desired
                await this.git.branch(['-M', branch]);
                // Push
                progress.report({ message: `Pushing to origin ${branch}...` });
                await this.git.push(['-u', 'origin', branch]);
                vscode.window.showInformationMessage('Git flow executed successfully! (Add, Commit, Push)');
                this._panel.webview.postMessage({ command: 'flowSuccess' });
            }
            catch (error) {
                vscode.window.showErrorMessage(`Git Flow Error: ${error.message}`);
            }
        });
    }
    dispose() {
        GitFlowPanel.currentPanel = undefined;
        this._panel.dispose();
        while (this._disposables.length) {
            const x = this._disposables.pop();
            if (x) {
                x.dispose();
            }
        }
    }
    _update() {
        const webview = this._panel.webview;
        this._panel.title = 'Antigravity Git Flow';
        this._panel.webview.html = this._getHtmlForWebview(webview);
    }
    _getHtmlForWebview(webview) {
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
                        padding: 20px;
                        display: flex;
                        flex-direction: column;
                        gap: 15px;
                    }
                    h1 { font-size: 1.5em; margin-bottom: 0; }
                    .form-group { display: flex; flex-direction: column; gap: 5px; }
                    label { font-weight: bold; }
                    select, textarea, input {
                        width: 100%;
                        padding: 8px;
                        box-sizing: border-box;
                        background-color: var(--vscode-input-background);
                        color: var(--vscode-input-foreground);
                        border: 1px solid var(--vscode-input-border);
                        border-radius: 4px;
                    }
                    select:focus, textarea:focus, input:focus {
                        outline: 1px solid var(--vscode-focusBorder);
                        border-color: var(--vscode-focusBorder);
                    }
                    button {
                        background-color: var(--vscode-button-background);
                        color: var(--vscode-button-foreground);
                        border: none;
                        padding: 10px 15px;
                        cursor: pointer;
                        border-radius: 4px;
                        font-weight: bold;
                        text-align: center;
                    }
                    button:hover { background-color: var(--vscode-button-hoverBackground); }
                    button:disabled { opacity: 0.5; cursor: not-allowed; }
                </style>
            </head>
            <body>
                <h1>Antigravity Git Flow</h1>
                <p>Add all, commit, and push in one go.</p>
                
                <div id="init-repo-section" style="display: none;" class="form-group">
                    <h2>Initialize Git Repository</h2>
                    <p>This project is not a Git repository. You can initialize it now.</p>
                    <div class="form-group" style="margin-bottom: 10px;">
                        <label for="remote-url">Remote Origin URL (Optional)</label>
                        <input type="text" id="remote-url" placeholder="https://github.com/user/repo.git">
                    </div>
                    <button id="init-btn">Initialize Git & Add Remote</button>
                </div>

                <div id="git-flow-section" style="display: none;">
                    <div class="form-group" style="margin-bottom: 15px;">
                        <label for="branch-select">Target Branch</label>
                        <div style="display: flex; gap: 10px;">
                            <select id="branch-select">
                                <option value="">Loading branches...</option>
                            </select>
                            <input type="text" id="new-branch" placeholder="Or type new branch (e.g. main)" style="display: none;" />
                            <button id="refresh-btn" type="button" style="width: auto;">Refresh</button>
                        </div>
                    </div>

                    <div class="form-group" style="margin-bottom: 15px;">
                        <label for="commit-message">Commit Message</label>
                        <textarea id="commit-message" rows="4" placeholder="Enter your commit message here..."></textarea>
                    </div>

                    <button id="execute-btn">Execute Git Flow (Add, Commit, Push)</button>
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
                        branchSelect.innerHTML = '<option value="">Loading branches...</option>';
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
                                    // Empty repository, no commits yet. Allow typing a branch name.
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
                                executeBtn.textContent = 'Execute Git Flow (Add, Commit, Push)';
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
GitFlowPanel.viewType = 'gitFlowPanel';
function deactivate() { }
//# sourceMappingURL=extension.js.map