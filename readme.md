# GitHub for Acode

Browse, edit, and commit to your GitHub repositories and gists straight from
Acode. You don't need to clone or download anything first. Files open in
Acode's normal editor, and saving writes your change back to GitHub.

## Features

- **Repositories.** Browse every repository you can access, grouped by owner,
  with its language, stars, and last update. Pick a branch and it opens as an
  Acode folder.
- **Full editing.** Open, edit, create, and delete files and folders. Every save
  is a commit, with an optional commit message prompt.
- **Branches.** Open any branch, or create a new one from an existing branch.
- **Gists.** Open, create, and delete gists and gist files, public or secret.
- **Safe saves.** If a file changed on GitHub after you opened it, Acode asks
  before overwriting it, and a save never silently replaces a commit pushed
  while it was in progress. Files saved in a
  non-UTF-8 encoding keep their exact bytes.
- **Secure sign-in.** Sign in with GitHub using a short device code, or use a
  personal access token. Sessions are stored encrypted.
- **Phone and tablet layouts.** On wide screens, the list and its details sit
  side by side.

## Get started

1. Tap the **GitHub** icon in Acode's sidebar, or run **GitHub** from the
   command palette.
2. Tap **Sign in with GitHub**. Acode shows a short code: tap **Copy code and
   open GitHub**, paste the code, approve access, and return to Acode.
3. Choose which repositories the app may access when GitHub asks. You can
   change this later.
4. Open the **Repositories** or **Gists** tab and pick what you want to edit.

**Sign in with GitHub** needs Acode 1.12.3 or newer. On older versions, tap
**Use personal access token** and paste a token from
[GitHub's token settings](https://github.com/settings/tokens). Grant only the
repository and gist access you need, and never paste a token anywhere except
the plugin's prompt.

## Repositories

Search by owner, name, or description using the search button in the title
bar. Select a repository to see its branches: the default branch is marked
**Default**, and tapping a branch opens it as a folder in Acode's file browser.
Use **New branch** to create a branch from an existing one.

By default, the plugin asks for a commit message on every save, create, or
delete. Turn off **Ask for commit message** in the plugin settings to use an
automatic message instead.

If a file changed on GitHub after you opened it, Acode warns you and asks
whether to overwrite it. Choose **Cancel**, reopen the file to get the latest
content, then make your change again. If someone pushes while a save is in
progress, the save stops with an error instead of overwriting their commit.

## Gists

The **Gists** tab lists your gists with their files. Tap a gist to see its
files, **Add file** to add one, or **New gist** to create a gist. To delete a
gist or a single file, open the **⋮** menu next to it.

Gist files larger than 1 MB can't be edited in Acode, because GitHub only sends
the first megabyte. Open those files on GitHub instead.

## Your account

Tap the account icon in the GitHub title bar, or run **GitHub account**, to:

- see which accounts and organizations the app can access, and change them on
  GitHub (**Repository access**)
- reconnect, switch accounts, or use a personal access token
- clear cached data, or sign out on this device

## Commands

| Command                | What it does                                             |
| ---------------------- | -------------------------------------------------------- |
| **GitHub**             | Open the GitHub workspace.                               |
| **Open repository**    | Pick a repository and branch, then open it as a folder.  |
| **Open gist**          | Open a gist file, or create a gist or gist file.         |
| **Delete gist**        | Pick a gist and delete it permanently.                   |
| **Delete gist file**   | Pick a gist, then delete one of its files permanently.   |
| **GitHub account**     | Reconnect, switch account, replace a token, or sign out. |
| **Clear GitHub cache** | Reload repository, branch, and gist lists from GitHub.   |

## Privacy and security

Your session is encrypted before it is saved to the plugin's local storage.
That encryption stops someone from casually reading the stored data, but its
key ships with the plugin, and all Acode plugins run in a shared WebView. So
install only plugins you trust. If your device or Acode setup might be
compromised, revoke the plugin's access on GitHub.

Tokens saved in plaintext by older versions of this plugin keep working. After
the first successful request they are encrypted, and the plaintext copy is
deleted only once the encrypted copy has been saved.

## Troubleshooting

- **Signed out or "authentication expired".** Open **GitHub account** and
  reconnect.
- **A new, renamed, or deleted repository or gist is missing.** Pull
  down on the list to refresh it, or run **Clear GitHub cache**.
- **A private or organization repository is missing.** In **GitHub account**,
  open your installation under **Repository access** and select the repository,
  or use **Add an installation** for another organization. An organization
  owner may need to approve the request.
- **Organization SAML error.** Use the **Authorize SAML access** button shown
  with the error, then retry.
- **"The source has changed" or "Changed on GitHub since it was opened".**
  Someone else pushed to the file. Reopen it and apply your edit again.
- **Saving fails for another reason.** Check that the app has write access to
  the repository and that the branch isn't protected against direct pushes.
- **Offline.** Network errors never sign you out. Reconnect and pull down to
  refresh.
- **The session can't be saved.** Free up storage on the device, then sign in
  again.

## Contributing

Bug reports and pull requests are welcome at
[Acode-Foundation/acode-plugin-github](https://github.com/Acode-Foundation/acode-plugin-github).
See [CONTRIBUTING.md](CONTRIBUTING.md) for the development setup, build, and
test workflow.
