const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { Window } = require('happy-dom');

const { withSourceModule } = require('./helpers/load-source-module');

test('page installs without a sidebar and first install opens sign-in once', async () => {
  const harness = createHarness();
  await withSourceModule(
    'githubPage.js',
    harness.globals,
    async ({ GitHubPage, safeGitHubUrl }) => {
      const originalLead = harness.page.lead;
      const originalLeadOnClick = originalLead.onclick;
      const originalOnHide = harness.page.onhide;
      const githubPage = new GitHubPage({
        config: harness.config,
        plugin: harness.plugin,
      });
      assert.equal(githubPage.install(harness.page), true);
      assert.equal(harness.page.lead, originalLead);
      assert.equal(harness.page.onhide, originalOnHide);
      assert.equal(harness.sidebarRequests, 0);
      assert.equal(await githubPage.showFirstUse(true), true);
      await settle();

      assert.equal(harness.page.showCalls, 1);
      assert.equal(harness.page.querySelectorAll('.g-si button').length, 2);
      for (const action of harness.page.querySelectorAll('.g-ha')) {
        assert.equal(action.hidden, true);
        assert.equal(action.classList.contains('hidden'), true);
      }
      assert.equal(harness.page.querySelector('.g-si.g-c'), null);
      assert.equal(
        harness.page.querySelector('.g-si h2').textContent,
        'Sign in to GitHub',
      );
      assert.notEqual(harness.page.querySelector('.g-si .g-logo'), null);
      assert.match(
        harness.page.querySelector('.g-si .g-auth-copy').textContent,
        /browse repositories and gists/i,
      );
      assert.equal(
        findButton(harness.page, 'Sign in with GitHub').textContent.trim(),
        'Sign in with GitHub',
      );
      assert.equal(
        findButton(harness.page, 'Sign in with GitHub').classList.contains(
          'primary',
        ),
        true,
      );
      findButton(harness.page, 'Use personal access token').click();
      await settle();
      assert.equal(harness.patPrompts, 1);
      assert.equal(safeGitHubUrl('https://github.com/login/device'), true);
      assert.equal(safeGitHubUrl('https://example.com/login'), false);

      harness.page.hide();
      assert.equal(await githubPage.showFirstUse(false), false);
      githubPage.destroy();
      assert.equal(harness.page.lead, originalLead);
      assert.equal(originalLead.onclick, originalLeadOnClick);
      assert.equal(
        harness.window.document.head.querySelector(
          'style[data-plugin="github-page"]',
        ),
        null,
      );
    },
  );
});

test('older Acode shows only the legacy PAT authentication action', async () => {
  const harness = createHarness();
  harness.plugin.authenticationMode = 'legacy';
  await withSourceModule(
    'githubPage.js',
    harness.globals,
    async ({ GitHubPage }) => {
      const githubPage = installPage(harness, GitHubPage);
      await githubPage.open();
      await settle();

      const actions = [...harness.page.querySelectorAll('.g-si button')];
      assert.equal(actions.length, 1);
      assert.equal(actions[0].textContent.trim(), 'Use personal access token');
      assert.equal(findButton(harness.page, 'Sign in with GitHub'), null);
      assert.match(
        harness.page.querySelector('.g-si .g-mu').textContent,
        /encrypted in the plugin's local storage/i,
      );
      actions[0].click();
      await settle();
      assert.equal(harness.patPrompts, 1);
      githubPage.destroy();
    },
  );
});

test('legacy PAT accounts omit GitHub App reconnect controls', async () => {
  const harness = createHarness({ signedIn: true });
  harness.plugin.authenticationMode = 'legacy';
  harness.setAccount({
    avatarUrl: null,
    id: 1,
    kind: 'pat',
    login: 'octocat',
  });
  await withSourceModule(
    'githubPage.js',
    harness.globals,
    async ({ GitHubPage }) => {
      const githubPage = installPage(harness, GitHubPage);
      await githubPage.open('account');
      await settle(3);

      assert.equal(
        findButton(harness.accountPage, 'Reconnect or switch'),
        null,
      );
      assert.notEqual(
        findButton(harness.accountPage, 'Replace personal access token'),
        null,
      );
      assert.equal(
        findButton(harness.accountPage, 'Add an installation'),
        null,
      );
      githubPage.destroy();
    },
  );
});

test('a provisional PAT renders the workspace with placeholder identity', async () => {
  const harness = createHarness({ signedIn: true });
  harness.setAccount({
    avatarUrl: null,
    id: 'legacy-pat',
    kind: 'pat',
    login: 'GitHub',
    pendingMigration: true,
  });
  harness.plugin.startupError = Object.assign(new Error('startup network'), {
    kind: 'network',
  });

  await withSourceModule(
    'githubPage.js',
    harness.globals,
    async ({ GitHubPage }) => {
      const githubPage = installPage(harness, GitHubPage);
      await githubPage.open('account');
      await settle(3);

      assert.equal(harness.accountPage.querySelector('.g-si'), null);
      assert.equal(
        harness.accountPage.querySelector('.g-i h2').textContent,
        'GitHub',
      );
      assert.match(
        harness.accountPage.querySelector('.g-i .g-mu').textContent,
        /finishing setup/i,
      );
      assert.notEqual(
        harness.accountPage.querySelector('.g-i .icon.account_circle'),
        null,
      );
      assert.doesNotMatch(
        harness.accountPage.textContent,
        /could not be reached/i,
      );
      githubPage.destroy();
    },
  );
});

test('repositories and gists load lazily with local search and tab state', async () => {
  const harness = createHarness({ signedIn: true });
  await withSourceModule(
    'githubPage.js',
    harness.globals,
    async ({ GitHubPage }) => {
      const githubPage = installPage(harness, GitHubPage);
      await githubPage.open();
      await settle(4);

      assert.equal(harness.calls.repositories, 1);
      assert.equal(harness.calls.gists, 0);
      assert.notEqual(findButton(harness.page, 'alpha'), null);
      assert.notEqual(findButton(harness.page, 'beta'), null);

      const searchAction = harness.page.querySelector(
        '[data-action="github-search"]',
      );
      assert.equal(searchAction.getAttribute('aria-label'), 'Search GitHub');
      assert.equal(searchAction.hidden, false);
      assert.equal(searchAction.classList.contains('hidden'), false);
      searchAction.click();
      const search = harness.page.querySelector(
        '[data-action="github-search-input"]',
      );
      search.value = 'acode';
      search.dispatchEvent(new harness.window.Event('input'));
      assert.equal(findButton(harness.page, 'alpha'), null);
      assert.notEqual(findButton(harness.page, 'beta'), null);
      assert.equal(harness.calls.repositories, 1);

      findButton(harness.page, 'beta').click();
      await settle(4);
      assert.equal(searchAction.hidden, true);
      assert.equal(searchAction.classList.contains('hidden'), true);
      assert.equal(harness.page.querySelector('[role="search"]'), null);
      harness.page.lead.click();
      // The kept filter comes back with its search bar so it can be cleared.
      assert.equal(
        harness.page.querySelector('[data-action="github-search"]').hidden,
        true,
      );
      assert.notEqual(harness.page.querySelector('[role="search"]'), null);
      assert.equal(
        harness.page.querySelector('[data-action="github-search-input"]').value,
        'acode',
      );
      assert.equal(findButton(harness.page, 'alpha'), null);
      harness.page.querySelector('[data-action="github-close-search"]').click();
      assert.notEqual(findButton(harness.page, 'alpha'), null);

      const repositoryTab = findButton(harness.page, 'Repositories');
      repositoryTab.dispatchEvent(
        new harness.window.KeyboardEvent('keydown', {
          bubbles: true,
          key: 'ArrowRight',
        }),
      );
      await settle(4);
      assert.equal(harness.calls.gists, 1);
      assert.notEqual(findButton(harness.page, 'Notes'), null);
      assert.equal(searchAction.hidden, true);
      assert.equal(searchAction.classList.contains('hidden'), true);
      assert.equal(
        harness.page
          .querySelector('#github-tab-gists')
          .getAttribute('aria-selected'),
        'true',
      );
      pullDown(harness);
      await settle(4);
      assert.equal(harness.calls.gists, 2);
      assert.equal(harness.calls.repositories, 1);
      githubPage.destroy();
    },
  );
});

test('signing out drops the search bar and its kept filter', async () => {
  const harness = createHarness({ signedIn: true });
  await withSourceModule(
    'githubPage.js',
    harness.globals,
    async ({ GitHubPage }) => {
      const githubPage = installPage(harness, GitHubPage);
      await githubPage.open();
      await settle(4);

      harness.page.querySelector('[data-action="github-search"]').click();
      const search = harness.page.querySelector(
        '[data-action="github-search-input"]',
      );
      search.value = 'acode';
      search.dispatchEvent(new harness.window.Event('input'));
      await githubPage.openAccount();
      await settle(4);

      harness.setAccount(null);
      await githubPage.accountChanged();
      await settle(4);
      assert.equal(harness.accountPage.isConnected, false);
      assert.equal(harness.page.querySelector('[role="search"]'), null);
      assert.notEqual(harness.page.querySelector('.g-si'), null);

      harness.setAccount({
        avatarUrl: null,
        id: 2,
        kind: 'github-app',
        login: 'octocat',
      });
      await githubPage.accountChanged();
      await settle(4);
      assert.equal(harness.page.querySelector('[role="search"]'), null);
      assert.notEqual(findButton(harness.page, 'alpha'), null);
      githubPage.destroy();
    },
  );
});

test('drill-down opens branches and gist files, then hides the page', async () => {
  const harness = createHarness({ signedIn: true });
  await withSourceModule(
    'githubPage.js',
    harness.globals,
    async ({ GitHubPage }) => {
      const githubPage = installPage(harness, GitHubPage);
      await githubPage.open();
      await settle(4);

      assert.doesNotMatch(harness.page.textContent, /\bnull\b|undefined/);
      findButton(harness.page, 'alpha').click();
      await settle(4);
      assert.equal(harness.page.querySelector('.g-w').dataset.route, 'detail');
      assert.doesNotMatch(harness.page.textContent, /\bnull\b|undefined/);
      assert.equal(harness.page.querySelector('.g-d .g-h').tagName, 'SECTION');
      const branches = [...harness.page.querySelectorAll('.g-d .g-rt')].map(
        (node) => node.textContent,
      );
      assert.deepEqual(branches, [
        'main',
        'dependabot/npm_and_yarn/plugin-transform-runtime-8.0.1',
      ]);
      assert.notEqual(harness.page.querySelector('.g-d .g-bl'), null);
      assert.equal(harness.page.querySelector('.g-m .g-bl'), null);
      assert.equal(
        harness.page.querySelectorAll('.g-d .icon.share').length,
        branches.length,
      );
      assert.equal(harness.page.querySelector('.g-d .g-bl .text'), null);
      assert.equal(harness.page.querySelector('.g-d .g-bl .value'), null);
      harness.page.lead.click();
      assert.equal(harness.page.querySelector('.g-w').dataset.route, 'root');
      findButton(harness.page, 'alpha').click();
      await settle(4);
      findButton(harness.page.querySelector('.g-d'), 'main').click();
      await settle();
      assert.deepEqual(harness.openedFolders, [['octocat', 'alpha', 'main']]);
      assert.equal(harness.page.hideCalls, 1);

      await githubPage.open('gists');
      await settle(4);
      findButton(harness.page, 'Notes').click();
      await settle(4);
      assert.notEqual(
        harness.page.querySelector('.g-d .icon.document-text'),
        null,
      );
      assert.equal(harness.page.querySelector('.g-d .g-bl'), null);
      findButton(harness.page.querySelector('.g-d'), 'notes.md').click();
      assert.deepEqual(harness.openedFiles, [['gist-1', 'notes.md']]);
      assert.equal(harness.page.hideCalls, 2);
      githubPage.destroy();
    },
  );
});

test('native title-bar controls handle back, search, and account actions', async () => {
  const harness = createHarness({ signedIn: true });
  await withSourceModule(
    'githubPage.js',
    harness.globals,
    async ({ GitHubPage }) => {
      const originalLead = harness.page.lead;
      const githubPage = installPage(harness, GitHubPage);
      await githubPage.open();
      await settle(4);

      const search = harness.page.querySelector(
        '[data-action="github-search"]',
      );
      const account = harness.page.querySelector(
        '[data-action="github-account"]',
      );
      assert.equal(search.tagName, 'BUTTON');
      assert.equal(search.type, 'button');
      assert.equal(search.getAttribute('aria-label'), 'Search GitHub');
      assert.equal(account.tagName, 'BUTTON');
      assert.equal(account.type, 'button');
      assert.equal(account.getAttribute('aria-label'), 'GitHub account');
      assert.equal(account.classList.contains('account_circle'), true);
      assert.equal(account.querySelector('img'), null);
      assert.equal(harness.page.querySelectorAll('.g-ha').length, 2);
      assert.equal(search.hidden, false);
      assert.equal(account.hidden, false);

      const before = account.className;
      account.click();
      account.click();
      await settle(3);
      assert.equal(harness.accountPages.length, 1);
      const accountPage = harness.accountPage;
      assert.equal(accountPage.dataset.title, 'GitHub account');
      assert.equal(accountPage.isConnected, true);
      assert.equal(accountPage.previousElementSibling, harness.page);
      // The GitHub page underneath, its icon included, is left as it was.
      assert.equal(harness.page.dataset.title, 'GitHub');
      assert.equal(harness.page.querySelector('.g-w').dataset.route, 'root');
      assert.equal(account.hidden, false);
      assert.equal(account.className, before);

      const back = harness.actionIds.get('acode.plugin.github:account');
      back.action();
      assert.equal(accountPage.isConnected, false);
      assert.equal(harness.actionIds.size, 0);
      assert.equal(harness.page.isConnected, true);
      assert.equal(harness.page.hideCalls, 0);

      account.click();
      await settle(3);
      assert.equal(harness.accountPages.length, 2);
      harness.accountPage.lead.click();
      assert.equal(harness.accountPage.isConnected, false);
      originalLead.click();
      assert.equal(harness.page.hideCalls, 1);
      githubPage.destroy();
    },
  );
});

test('a page opened above account does not close the pages below it', async () => {
  const harness = createHarness({ signedIn: true });
  let hidden = 0;
  await withSourceModule(
    'githubPage.js',
    harness.globals,
    async ({ GitHubPage }) => {
      const githubPage = new GitHubPage({
        config: harness.config,
        onHide: () => {
          hidden += 1;
        },
        plugin: harness.plugin,
      });
      githubPage.install(harness.page);
      await githubPage.openAccount();
      await settle(4);

      // What Acode does to the third page from the top.
      const placeholder = harness.window.document.createElement('span');
      harness.page.handler = { $replacement: placeholder };
      harness.page.replaceWith(placeholder);
      harness.page.emit('hide');
      assert.equal(hidden, 0);
      assert.equal(harness.accountPage.isConnected, true);

      placeholder.replaceWith(harness.page);
      harness.page.hide();
      assert.equal(hidden, 1);
      assert.equal(harness.accountPage.isConnected, false);
      githubPage.destroy();
    },
  );
});

test('account avatar keeps a visible fallback until the image loads', async () => {
  const harness = createHarness({
    avatarUrl: 'https://avatars.githubusercontent.com/u/1?v=4',
    signedIn: true,
  });
  await withSourceModule(
    'githubPage.js',
    harness.globals,
    async ({ GitHubPage }) => {
      const githubPage = installPage(harness, GitHubPage);
      await githubPage.open('account');
      await settle(4);

      const account = harness.accountPage.querySelector('.g-i');
      assert.notEqual(account.querySelector('.icon.account_circle.g-av'), null);
      assert.equal(account.querySelector('img'), null);

      const image = harness.createdImages.at(-1);
      image.dispatchEvent(new harness.window.Event('load'));
      assert.equal(account.querySelector('img.g-av'), image);
      assert.equal(account.querySelector('.icon.account_circle'), null);
      githubPage.destroy();
    },
  );
});

test('phone titles follow details while wide layouts retain the GitHub title', async () => {
  for (const [wide, expectedTitle] of [
    [false, 'alpha'],
    [true, 'GitHub'],
  ]) {
    const harness = createHarness({ signedIn: true, wide });
    await withSourceModule(
      'githubPage.js',
      harness.globals,
      async ({ GitHubPage }) => {
        const githubPage = installPage(harness, GitHubPage);
        await githubPage.open();
        await settle(4);
        findButton(harness.page, 'alpha').click();
        await settle(4);
        assert.equal(harness.page.dataset.title, expectedTitle);
        githubPage.destroy();
      },
    );
  }
});

test('successful refresh and back navigation clear stale account errors', async () => {
  const harness = createHarness({ signedIn: true });
  harness.plugin.signInWithGitHub = async () => {
    throw new Error('internal detail must stay private');
  };
  await withSourceModule(
    'githubPage.js',
    harness.globals,
    async ({ GitHubPage }) => {
      const githubPage = installPage(harness, GitHubPage);
      await githubPage.open('account');
      await settle(3);
      findButton(harness.accountPage, 'Reconnect or switch').click();
      await settle(4);
      assert.match(
        harness.accountPage.textContent,
        /Acode could not process GitHub data/,
      );
      assert.equal(
        harness.accountPage.textContent.includes(
          'internal detail must stay private',
        ),
        false,
      );

      pullDown(harness, { page: harness.accountPage, pane: '.g-d' });
      await settle(4);
      assert.equal(
        harness.accountPage.textContent.includes(
          'Acode could not process GitHub data',
        ),
        false,
      );

      findButton(harness.accountPage, 'Reconnect or switch').click();
      await settle(4);
      harness.accountPage.lead.click();
      assert.equal(harness.accountPage.isConnected, false);
      await githubPage.openAccount();
      await settle(4);
      assert.equal(harness.accountPages.length, 2);
      assert.doesNotMatch(
        harness.accountPage.textContent,
        /Acode could not process GitHub data/,
      );
      githubPage.destroy();
    },
  );
});

test('repository failures stay scoped while gists and account remain usable', async () => {
  const error = Object.assign(new Error('secret response'), {
    kind: 'network',
    operation: 'installations',
    status: 503,
    transport: 'native',
  });
  const harness = createHarness({ signedIn: true });
  harness.plugin.getRepositories = async () => {
    harness.calls.repositories += 1;
    throw error;
  };

  await withSourceModule(
    'githubPage.js',
    harness.globals,
    async ({ GitHubPage }) => {
      const githubPage = installPage(harness, GitHubPage);
      await githubPage.open();
      await settle(4);
      assert.match(
        harness.page.textContent,
        /Diagnostic: installations\/native\/network\/503/,
      );
      assert.equal(harness.page.textContent.includes('secret response'), false);

      findButton(harness.page, 'Gists').click();
      await settle(4);
      assert.notEqual(findButton(harness.page, 'Notes'), null);
      await githubPage.openAccount();
      await settle(3);
      assert.match(harness.accountPage.textContent, /octocat/);
      assert.notEqual(
        findButton(harness.accountPage, 'Reconnect or switch'),
        null,
      );
      githubPage.destroy();
    },
  );
});

test('zero installations offers repository access without blocking gists', async () => {
  const harness = createHarness({ signedIn: true });
  harness.plugin.getInstallations = async () => [];
  harness.plugin.getRepositories = async () => [];
  await withSourceModule(
    'githubPage.js',
    harness.globals,
    async ({ GitHubPage }) => {
      const githubPage = installPage(harness, GitHubPage);
      await githubPage.open();
      await settle(4);
      assert.notEqual(
        findButton(harness.page, 'Choose repositories on GitHub'),
        null,
      );
      assert.equal(
        harness.page.querySelector('[data-action="github-search"]').hidden,
        true,
      );
      findButton(harness.page, 'Gists').click();
      await settle(4);
      assert.notEqual(findButton(harness.page, 'Notes'), null);
      githubPage.destroy();
    },
  );
});

test('device flow is accessible in-page and copies its code', async () => {
  const harness = createHarness();
  let rejectSignIn;
  harness.plugin.signInWithGitHub = ({ onCode }) => {
    onCode({
      expiresAt: Date.now() + 60_000,
      userCode: 'ABCD-EFGH',
      verificationUri: 'https://github.com/login/device',
    });
    return new Promise((_resolve, reject) => {
      rejectSignIn = reject;
    });
  };
  harness.plugin.cancelSignIn = () => {
    const error = new Error('cancelled');
    error.kind = 'cancelled';
    rejectSignIn(error);
  };

  await withSourceModule(
    'githubPage.js',
    harness.globals,
    async ({ GitHubPage }) => {
      const githubPage = installPage(harness, GitHubPage);
      await githubPage.open();
      findButton(harness.page, 'Sign in with GitHub').click();
      await settle();
      assert.equal(harness.activeCountdowns, 1);
      assert.match(harness.page.textContent, /ABCD-EFGH/);
      assert.equal(
        harness.page.querySelector('.g-dv h2').textContent,
        'Finish signing in',
      );
      assert.notEqual(harness.page.querySelector('.g-dv .g-logo'), null);
      assert.equal(
        findButton(harness.page, 'Cancel').classList.contains('text'),
        true,
      );

      findButton(harness.page, 'Copy code and open GitHub').click();
      await settle();
      assert.deepEqual(harness.copied, ['ABCD-EFGH']);
      assert.deepEqual(harness.opened, ['https://github.com/login/device']);
      findButton(harness.page, 'Cancel').click();
      await settle(3);
      assert.equal(harness.activeCountdowns, 0);
      githubPage.destroy();
    },
  );
});

test('successful device authorization clears its countdown interval', async () => {
  const harness = createHarness();
  harness.plugin.signInWithGitHub = async ({ onCode }) => {
    onCode({
      expiresAt: Date.now() + 60_000,
      userCode: 'ABCD-EFGH',
      verificationUri: 'https://github.com/login/device',
    });
    harness.setAccount({
      avatarUrl: null,
      id: 1,
      kind: 'github-app',
      login: 'octocat',
    });
  };

  await withSourceModule(
    'githubPage.js',
    harness.globals,
    async ({ GitHubPage }) => {
      const githubPage = installPage(harness, GitHubPage);
      await githubPage.open();
      findButton(harness.page, 'Sign in with GitHub').click();
      await settle(4);
      assert.equal(harness.activeCountdowns, 0);
      githubPage.destroy();
    },
  );
});

test('authentication failures show only redacted native diagnostics', async () => {
  const harness = createHarness();
  harness.plugin.signInWithGitHub = async ({ onCode }) => {
    onCode({
      expiresAt: Date.now() + 60_000,
      userCode: 'ABCD-EFGH',
      verificationUri: 'https://github.com/login/device',
    });
    throw Object.assign(new Error('TLS details and private request data'), {
      kind: 'network',
      nativeCode: -2,
      operation: 'device-code',
      transport: 'native',
    });
  };

  await withSourceModule(
    'githubPage.js',
    harness.globals,
    async ({ GitHubPage }) => {
      const githubPage = installPage(harness, GitHubPage);
      await githubPage.open();
      findButton(harness.page, 'Sign in with GitHub').click();
      await settle(3);
      assert.match(
        harness.page.textContent,
        /Diagnostic: device-code\/native\/network\/-2/,
      );
      assert.equal(harness.page.textContent.includes('private request'), false);
      assert.equal(harness.activeCountdowns, 0);
      githubPage.destroy();
    },
  );
});

test('authentication setup failures identify only their safe bridge stage', async () => {
  const harness = createHarness();
  harness.plugin.signInWithGitHub = async () => {
    throw Object.assign(new Error('private native exception'), {
      kind: 'internal',
      operation: 'device-code',
      phase: 'request-create',
      transport: 'native',
    });
  };

  await withSourceModule(
    'githubPage.js',
    harness.globals,
    async ({ GitHubPage }) => {
      const githubPage = installPage(harness, GitHubPage);
      await githubPage.open();
      findButton(harness.page, 'Sign in with GitHub').click();
      await settle(3);
      assert.match(
        harness.page.textContent,
        /Diagnostic: device-code\/native\/internal\/request-create/,
      );
      assert.equal(harness.page.textContent.includes('private native'), false);
      githubPage.destroy();
    },
  );
});

test('account content uses native sections and destructive actions use Acode menus', async () => {
  const harness = createHarness({ signedIn: true });
  await withSourceModule(
    'githubPage.js',
    harness.globals,
    async ({ GitHubPage }) => {
      const githubPage = installPage(harness, GitHubPage);
      await githubPage.openAccount();
      await settle(4);

      const labels = [...harness.accountPage.querySelectorAll('.g-d .g-sl')]
        .map((node) => node.textContent)
        .sort();
      assert.deepEqual(labels, ['Account', 'Repository access', 'Session']);
      assert.notEqual(
        findButton(harness.accountPage, 'Reconnect or switch'),
        null,
      );
      assert.notEqual(
        findButton(harness.accountPage, 'Use personal access token'),
        null,
      );
      assert.notEqual(findButton(harness.accountPage, 'Sign out'), null);

      await githubPage.open('gists');
      await settle(4);
      const more = harness.page.querySelector(
        '[aria-label="More actions for Notes"]',
      );
      more.click();
      const menu = harness.menus.at(-1);
      assert.equal(menu.showCalls, 1);
      assert.deepEqual(menu.items, [['Delete gist', '0']]);
      menu.select('0');
      await settle(4);
      assert.deepEqual(harness.deletedGists, ['gist-1']);
      assert.equal(harness.page.querySelector('.github-overflow'), null);
      githubPage.destroy();
    },
  );
});

test('installation resume uses the shared repository-access refresh', async () => {
  const harness = createHarness({ signedIn: true });
  await withSourceModule(
    'githubPage.js',
    harness.globals,
    async ({ GitHubPage }) => {
      const githubPage = installPage(harness, GitHubPage);
      await githubPage.openAccount();
      await settle(4);

      findButton(harness.accountPage, 'Add an installation').click();
      assert.deepEqual(harness.opened, [harness.config.installUrl]);
      githubPage.handleResume();
      assert.equal(harness.calls.repositoryAccessRefresh, 1);

      await githubPage.handleResume(true);
      githubPage.handleResume();
      assert.equal(harness.calls.repositoryAccessRefresh, 1);
      githubPage.destroy();
    },
  );
});

test('account changes permanently invalidate older resource requests', async () => {
  const harness = createHarness({ signedIn: true });
  const accountA = deferred();
  const accountAInstallations = deferred();
  let installationLoads = 0;
  let repositoryLoads = 0;
  harness.plugin.getRepositories = async () => {
    repositoryLoads += 1;
    if (repositoryLoads === 1) return accountA.promise;
    return [repository('account-b-repository', 'account-b', 2)];
  };
  harness.plugin.getInstallations = async () => {
    installationLoads += 1;
    if (installationLoads === 1) return accountAInstallations.promise;
    return [{ account: { login: 'account-b' }, id: 2 }];
  };

  await withSourceModule(
    'githubPage.js',
    harness.globals,
    async ({ GitHubPage }) => {
      const githubPage = installPage(harness, GitHubPage);
      await githubPage.open();
      await settle();

      harness.setAccount({
        avatarUrl: null,
        id: 2,
        kind: 'github-app',
        login: 'account-b',
      });
      await githubPage.accountChanged();
      await settle(3);
      assert.notEqual(findButton(harness.page, 'account-b-repository'), null);
      await githubPage.openAccount();
      await settle(3);
      assert.match(harness.accountPage.textContent, /account-b/);

      accountA.resolve([repository('account-a-repository', 'account-a', 1)]);
      accountAInstallations.resolve([
        { account: { login: 'account-a' }, id: 1 },
      ]);
      await settle(3);
      assert.match(harness.page.textContent, /account-b-repository/);
      assert.doesNotMatch(harness.page.textContent, /account-a/);
      assert.equal(
        harness.accountPage.textContent.includes('account-a'),
        false,
      );
      githubPage.destroy();
    },
  );
});

test('account changes invalidate stale gist page loads', async () => {
  const harness = createHarness({ signedIn: true });
  const accountA = deferred();
  let loads = 0;
  harness.plugin.getGists = async () => {
    loads += 1;
    if (loads === 1) return accountA.promise;
    return [{ description: 'Account B gist', files: {}, id: 'gist-b' }];
  };

  await withSourceModule(
    'githubPage.js',
    harness.globals,
    async ({ GitHubPage }) => {
      const githubPage = installPage(harness, GitHubPage);
      await githubPage.open('gists');
      await settle();

      harness.setAccount({
        avatarUrl: null,
        id: 2,
        kind: 'github-app',
        login: 'account-b',
      });
      await githubPage.accountChanged();
      await settle(3);
      assert.notEqual(findButton(harness.page, 'Account B gist'), null);

      accountA.resolve([
        { description: 'Account A gist', files: {}, id: 'gist-a' },
      ]);
      await settle(3);
      assert.equal(findButton(harness.page, 'Account A gist'), null);
      assert.notEqual(findButton(harness.page, 'Account B gist'), null);
      githubPage.destroy();
    },
  );
});

test('account changes invalidate stale repository and gist detail loads', async () => {
  for (const kind of ['repository', 'gist']) {
    const harness = createHarness({ signedIn: true });
    const accountA = deferred();
    if (kind === 'repository') {
      harness.plugin.getBranches = () => accountA.promise;
    } else {
      harness.plugin.getGistFiles = () => accountA.promise;
    }

    await withSourceModule(
      'githubPage.js',
      harness.globals,
      async ({ GitHubPage }) => {
        const githubPage = installPage(harness, GitHubPage);
        await githubPage.open(kind === 'repository' ? 'repositories' : 'gists');
        await settle(4);
        findButton(
          harness.page,
          kind === 'repository' ? 'alpha' : 'Notes',
        ).click();
        await settle();

        harness.setAccount({
          avatarUrl: null,
          id: 2,
          kind: 'github-app',
          login: 'account-b',
        });
        await githubPage.accountChanged();
        accountA.resolve([
          kind === 'repository'
            ? { name: 'account-a-stale-branch' }
            : 'account-a-stale-file.md',
        ]);
        await settle(4);
        assert.equal(
          harness.page.textContent.includes('account-a-stale'),
          false,
        );
        githubPage.destroy();
      },
    );
  }
});

test('overlapping refreshes commit only the newest resource request', async () => {
  const harness = createHarness({ signedIn: true });
  const first = deferred();
  const second = deferred();

  await withSourceModule(
    'githubPage.js',
    harness.globals,
    async ({ GitHubPage }) => {
      const githubPage = installPage(harness, GitHubPage);
      await githubPage.open();
      await settle(4);
      let refreshLoads = 0;
      harness.plugin.getRepositories = async () => {
        refreshLoads += 1;
        return refreshLoads === 1 ? first.promise : second.promise;
      };

      pullDown(harness);
      await settle();
      // A plugin-side access change reloads while the pull is still running.
      githubPage.handleResume(true);
      await settle();
      second.resolve([repository('newest-repository', 'octocat', 3)]);
      await settle(3);
      assert.notEqual(findButton(harness.page, 'newest-repository'), null);

      first.resolve([repository('stale-repository', 'octocat', 4)]);
      await settle(3);
      assert.equal(findButton(harness.page, 'stale-repository'), null);
      assert.notEqual(findButton(harness.page, 'newest-repository'), null);
      githubPage.destroy();
    },
  );
});

test('pull to refresh reloads once from the top and leaves scrolling alone', async () => {
  const harness = createHarness({ signedIn: true });
  await withSourceModule(
    'githubPage.js',
    harness.globals,
    async ({ GitHubPage }) => {
      const githubPage = installPage(harness, GitHubPage);
      await githubPage.open();
      await settle(4);
      const indicator = harness.page.querySelector('.g-pr');
      const icon = indicator.querySelector('.icon.refresh');
      const list = harness.page.querySelector('.g-m');

      // Too short, sideways, upward, cancelled, or not at the top.
      assert.equal(pullDown(harness, { y: 60 }), true);
      assert.equal(pullDown(harness, { x: 300 }), false);
      assert.equal(pullDown(harness, { y: -200 }), false);
      pullDown(harness, { end: 'touchcancel' });

      // A wobble before the real movement decides nothing.
      assert.equal(
        pullDown(harness, { wobble: { x: 0, y: 1 }, y: -200 }),
        false,
      );
      assert.equal(pullDown(harness, { wobble: { x: 1, y: 0 }, y: 60 }), true);

      // The icon grows with the pull.
      pullDown(harness, { end: 'none', y: 48 });
      assert.match(icon.style.transform, /scale\(0\.50\)/);
      pullDown(harness, { end: 'none', y: 144 });
      assert.match(icon.style.transform, /scale\(1\.50\)/);
      pullDown(harness, { end: 'touchcancel' });
      list.scrollTop = 40;
      assert.equal(pullDown(harness), false);
      list.scrollTop = 0;
      await settle(4);
      assert.equal(harness.calls.repositories, 1);
      assert.equal(indicator.style.height, '0px');

      const pending = deferred();
      let loads = 0;
      harness.plugin.getRepositories = () => {
        loads += 1;
        return pending.promise;
      };
      assert.equal(pullDown(harness), true);
      pullDown(harness);
      await settle();
      assert.equal(loads, 1);
      assert.equal(indicator.style.height, '48px');
      assert.equal(icon.classList.contains('g-spin'), true);
      assert.notEqual(findButton(harness.page, 'alpha'), null);
      pending.resolve([repository('fresh', 'octocat', 3)]);
      await settle(4);
      assert.notEqual(findButton(harness.page, 'fresh'), null);
      assert.equal(indicator.style.height, '0px');
      assert.equal(icon.classList.contains('g-spin'), false);

      // Leaving the view ends its indicator even if the request never does.
      harness.plugin.getRepositories = () => new Promise(() => {});
      pullDown(harness);
      assert.equal(indicator.style.height, '48px');
      harness.page.querySelector('#github-tab-gists').click();
      assert.equal(indicator.style.height, '0px');
      githubPage.destroy();
    },
  );
});

test('going back during a detail refresh frees the list for a new pull', async () => {
  const harness = createHarness({ signedIn: true });
  await withSourceModule(
    'githubPage.js',
    harness.globals,
    async ({ GitHubPage }) => {
      const githubPage = installPage(harness, GitHubPage);
      await githubPage.open();
      await settle(4);
      findButton(harness.page, 'alpha').click();
      await settle(4);
      harness.plugin.getBranches = () => new Promise(() => {});
      pullDown(harness, { pane: '.g-d' });
      const indicator = harness.page.querySelector('.g-pr');
      assert.equal(indicator.style.height, '48px');
      harness.page.lead.click();
      assert.equal(indicator.style.height, '0px');
      pullDown(harness);
      await settle(4);
      assert.equal(harness.calls.repositories, 2);
      githubPage.destroy();
    },
  );
});

test('wide layouts refresh the pane that was pulled', async () => {
  const harness = createHarness({ signedIn: true, wide: true });
  await withSourceModule(
    'githubPage.js',
    harness.globals,
    async ({ GitHubPage }) => {
      const githubPage = installPage(harness, GitHubPage);
      await githubPage.open();
      await settle(4);
      findButton(harness.page, 'alpha').click();
      await settle(4);
      let branchLoads = 0;
      harness.plugin.getBranches = async () => {
        branchLoads += 1;
        return [{ name: 'main' }];
      };
      pullDown(harness);
      await settle(4);
      assert.equal(harness.calls.repositories, 2);
      assert.equal(branchLoads, 0);
      pullDown(harness, { pane: '.g-d' });
      await settle(4);
      assert.equal(harness.calls.repositories, 2);
      assert.equal(branchLoads, 1);
      githubPage.destroy();
    },
  );
});

test('a pull still ends when a render removes the touched row', async () => {
  const harness = createHarness({ signedIn: true });
  await withSourceModule(
    'githubPage.js',
    harness.globals,
    async ({ GitHubPage }) => {
      const githubPage = installPage(harness, GitHubPage);
      await githubPage.open();
      await settle(4);
      const indicator = harness.page.querySelector('.g-pr');
      const removeRow = (row) => row.remove();
      pullDown(harness, { beforeEnd: removeRow, pane: '.g-m .g-it', y: 60 });
      assert.equal(indicator.style.height, '0px');
      pullDown(harness, { beforeEnd: removeRow, pane: '.g-m .g-it' });
      await settle(4);
      assert.equal(harness.calls.repositories, 2);
      assert.equal(indicator.style.height, '0px');

      // The pull keeps following the finger after the row is gone.
      const pulled = { beforeMove: removeRow, pane: '.g-m .g-it' };
      pullDown(harness, { ...pulled, wobble: { x: 0, y: 200 }, y: 20 });
      await settle(4);
      assert.equal(harness.calls.repositories, 2);
      assert.equal(
        pullDown(harness, { ...pulled, wobble: { x: 0, y: 20 }, y: 200 }),
        true,
      );
      await settle(4);
      assert.equal(harness.calls.repositories, 3);
      assert.equal(indicator.style.height, '0px');
      githubPage.destroy();
    },
  );
});

test('workspace stylesheet stays scoped to Acode primitives and theme tokens', () => {
  const css = fs.readFileSync(
    path.join(__dirname, '..', 'src', 'githubPage.css'),
    'utf8',
  );
  assert.match(css, /\.github-page/);
  assert.match(css, /\.g-w \.g-ls/);
  assert.match(css, /var\(--(?:active|border|primary|secondary)-/);
  assert.match(css, /min-height: 44px/);
  assert.match(
    css,
    /\.g-a\s*{[^}]*gap: 10px;[^}]*padding: 10px 16px;[^}]*border-radius: 8px;/s,
  );
  assert.match(
    css,
    /\.g-si,\s*\.g-dv\s*{[^}]*padding: 40px 24px;[^}]*background: var\(--g5\);/s,
  );
  assert.match(css, /\.g-logo\s*{[^}]*width: 64px;[^}]*height: 64px;/s);
  assert.doesNotMatch(css, /github-launcher-icon/);
  assert.match(
    css,
    /\.github-page\s*{[^}]*color: var\(--g2\);[^}]*background: var\(--g5\);/s,
  );
  assert.match(css, /\.g-c,[^{]+{[^}]*color: var\(--g2\);/s);
  // Lists sit flat on the page, like Acode's settings.
  assert.doesNotMatch(css, /\.g-c,[^{]+{[^}]*(?:background|border)/s);
  assert.match(css, /\.g-o\s*{[^}]*color: var\(--g2\);/s);
  assert.match(
    css,
    /\.g-o\s*{[^}]*min-height: 56px;[^}]*gap: 12px;[^}]*padding: 12px 16px;/s,
  );
  assert.match(css, /\.g-rc\s*{[^}]*flex-direction: column;/s);
  assert.match(
    css,
    /\.g-w \.g-bl \.g-rt\s*{[^}]*overflow-wrap: anywhere;[^}]*white-space: normal;[^}]*-webkit-line-clamp: 2;/s,
  );
  assert.match(css, /\.g-m,[^{]+{[^}]*overflow: hidden auto;/s);
  assert.match(css, /\.g-b\s*{[^}]*flex-shrink: 0;/s);
  assert.doesNotMatch(css, /\b(?:position|z-index)\s*:/);
  assert.doesNotMatch(
    css,
    /#[\da-f]{3,8}\b|rgba?\(|hsla?\(|:\s*(?:black|white)\b/i,
  );
  assert.doesNotMatch(css, /\.github-overflow|\.github-button/);
  const source = fs.readFileSync(
    path.join(__dirname, '..', 'src', 'githubPage.js'),
    'utf8',
  );
  assert.doesNotMatch(source, /className: ['"](?:container|value)['"]/);
});

for (const reducedMotion of [false, true]) {
  test(`tab underline overrides Acode width (reduced motion: ${reducedMotion})`, async () => {
    const harness = createHarness({ signedIn: true });
    harness.window.happyDOM.settings.device.prefersReducedMotion = reducedMotion
      ? 'reduce'
      : 'no-preference';
    const hostStyle = harness.window.document.createElement('style');
    // Compiled selector and geometry from Acode's styles/page.scss.
    hostStyle.textContent = `
    wc-page .main > .options { position: relative; display: flex; height: 40px; }
    wc-page .main > .options > * { position: relative; display: flex; flex: 1; }
    wc-page .main > .options .tab-indicator {
      position: absolute; bottom: 0; left: 0; height: 2px; width: 1px;
      background-color: var(--active-color); transform-origin: left center;
    }
  `;
    harness.window.document.documentElement.style.setProperty(
      '--active-color',
      'rgb(51, 153, 255)',
    );
    harness.window.document.head.append(hostStyle);
    await withSourceModule(
      'githubPage.js',
      harness.globals,
      async ({ GitHubPage }) => {
        const page = installPage(harness, GitHubPage);
        await page.open();
        await settle(4);
        const indicator = harness.page.querySelector('.tab-indicator');
        for (const label of ['Repositories', 'Gists', 'Repositories']) {
          findButton(harness.page, label).click();
          const style = harness.window.getComputedStyle(indicator);
          assert.equal(style.width, '50%');
          assert.equal(style.height, '2px');
          assert.equal(style.position, 'absolute');
          assert.equal(style.backgroundColor, 'rgb(51, 153, 255)');
          assert.equal(
            style.transform,
            label === 'Gists' ? 'translateX(100%)' : '',
          );
        }
        assert.equal(
          harness.window.getComputedStyle(indicator).transition,
          reducedMotion ? 'none' : 'transform 180ms',
        );
        page.destroy();
      },
    );
  });
}

test('branch layout overrides Acode list flex and action overflow', () => {
  const window = new Window();
  const acodeStyle = window.document.createElement('style');
  acodeStyle.textContent = `
    .list > .list-item .container .text { flex: 1.2; position: absolute; }
    .list > .list-item .container .value { flex: 0.8; position: absolute; }
    .list > .list-item [data-action] { overflow: auto !important; }
  `;
  const pluginStyle = window.document.createElement('style');
  pluginStyle.textContent = fs.readFileSync(
    path.join(__dirname, '..', 'src', 'githubPage.css'),
    'utf8',
  );
  window.document.head.append(acodeStyle, pluginStyle);

  const page = window.document.createElement('section');
  page.className = 'github-page';
  page.innerHTML = `
    <div class="g-w">
      <div class="g-m"></div>
      <div class="g-d">
        <div class="list g-ls g-bl">
          <div class="list-item g-it">
            <button class="g-o" data-action="open">
              <span class="icon share"></span>
              <span class="g-rc">
              <span class="g-rh">
                  <span class="g-rt">averylongunbrokenbranchnamethatcannotfit</span>
                  <span class="g-b">Default</span>
                </span>
              <span class="g-rm">Primary branch</span>
              </span>
              <span class="icon arrow_forward_ios"></span>
            </button>
          </div>
        </div>
      </div>
    </div>
  `;
  window.document.body.append(page);

  const row = page.querySelector('.g-o');
  const titleLine = page.querySelector('.g-rh');
  const metadata = page.querySelector('.g-rm');
  const title = page.querySelector('.g-rt');
  const content = page.querySelector('.g-rc');
  assert.equal(window.getComputedStyle(row).overflow, 'hidden');
  assert.notEqual(window.getComputedStyle(titleLine).position, 'absolute');
  assert.notEqual(window.getComputedStyle(metadata).position, 'absolute');
  assert.equal(metadata.classList.contains('value'), false);
  assert.equal(titleLine.classList.contains('text'), false);
  assert.equal(content.classList.contains('container'), false);
  assert.equal(window.getComputedStyle(title).overflowWrap, 'anywhere');
  assert.equal(
    window.getComputedStyle(page.querySelector('.g-m')).overflow,
    'hidden auto',
  );
  assert.equal(
    window.getComputedStyle(page.querySelector('.g-d')).overflow,
    'hidden auto',
  );
});

test('repository detail heading does not inherit Acode page-header layout', async () => {
  const harness = createHarness({ signedIn: true });
  const acodeStyle = harness.window.document.createElement('style');
  acodeStyle.textContent = `
    wc-page header { position: sticky; width: 100%; }
  `;
  harness.window.document.head.append(acodeStyle);

  await withSourceModule(
    'githubPage.js',
    harness.globals,
    async ({ GitHubPage }) => {
      const githubPage = installPage(harness, GitHubPage);
      await githubPage.open();
      await settle(4);
      findButton(harness.page, 'alpha').click();
      await settle(4);

      const nativeHeader = harness.page.querySelector(':scope > header');
      const detailHeading = harness.page.querySelector('.g-d .g-h');
      assert.equal(
        harness.window.getComputedStyle(nativeHeader).position,
        'sticky',
      );
      assert.notEqual(
        harness.window.getComputedStyle(detailHeading).position,
        'sticky',
      );
      assert.equal(detailHeading.tagName, 'SECTION');
      assert.notEqual(detailHeading, nativeHeader);
      githubPage.destroy();
    },
  );
});

test('workspace surfaces resolve light, dark, and custom Acode themes', () => {
  const css = fs.readFileSync(
    path.join(__dirname, '..', 'src', 'githubPage.css'),
    'utf8',
  );
  const themes = [
    [
      'rgb(255, 255, 255)',
      'rgb(25, 25, 25)',
      'rgb(248, 248, 248)',
      'rgb(35, 35, 35)',
    ],
    [
      'rgb(20, 20, 20)',
      'rgb(240, 240, 240)',
      'rgb(32, 32, 32)',
      'rgb(232, 232, 232)',
    ],
    [
      'rgb(30, 25, 55)',
      'rgb(244, 230, 255)',
      'rgb(45, 35, 75)',
      'rgb(255, 240, 210)',
    ],
  ];

  for (const [surface, textColor, popup, popupText] of themes) {
    const window = new Window();
    const style = window.document.createElement('style');
    style.textContent = css;
    window.document.head.append(style);
    const root = window.document.documentElement.style;
    root.setProperty('--secondary-color', surface);
    root.setProperty('--secondary-text-color', textColor);
    root.setProperty('--popup-background-color', popup);
    root.setProperty('--popup-text-color', popupText);
    root.setProperty('--active-color', textColor);
    root.setProperty('--active-icon-color', surface);
    root.setProperty('--button-background-color', textColor);
    root.setProperty('--button-text-color', surface);

    const page = window.document.createElement('section');
    page.className = 'github-page';
    const card = window.document.createElement('section');
    card.className = 'g-c';
    const row = window.document.createElement('button');
    row.className = 'g-o';
    const metadata = window.document.createElement('span');
    metadata.className = 'g-mu';
    const action = window.document.createElement('button');
    action.className = 'g-a';
    card.append(row, metadata);
    page.append(card, action);
    window.document.body.append(page);

    assert.equal(window.getComputedStyle(page).color, textColor);
    assert.equal(window.getComputedStyle(page).background, surface);
    assert.equal(window.getComputedStyle(card).color, textColor);
    assert.equal(window.getComputedStyle(card).background, '');
    assert.equal(window.getComputedStyle(row).color, textColor);
    assert.equal(window.getComputedStyle(action).color, textColor);
    assert.equal(window.getComputedStyle(action).background, surface);
  }
});

test('flat content stays readable when popups and pages differ in lightness', () => {
  const css = fs.readFileSync(
    path.join(__dirname, '..', 'src', 'githubPage.css'),
    'utf8',
  );
  const light = 'rgb(250, 250, 250)';
  const dark = 'rgb(20, 20, 20)';
  for (const [surface, text] of [
    [dark, light],
    [light, dark],
  ]) {
    const window = new Window();
    const style = window.document.createElement('style');
    style.textContent = css;
    window.document.head.append(style);
    const root = window.document.documentElement.style;
    root.setProperty('--secondary-color', surface);
    root.setProperty('--secondary-text-color', text);
    // Popups are the other way around: their text matches the page surface.
    root.setProperty('--popup-background-color', text);
    root.setProperty('--popup-text-color', surface);

    const page = window.document.createElement('section');
    page.className = 'github-page';
    page.innerHTML = `
      <div class="g-w">
        <div class="g-i"><div class="g-ap"><h2 data-flat>octocat</h2></div></div>
        <div class="g-h"><div class="g-dt"><h2 data-flat>alpha</h2></div></div>
        <div class="g-c" data-flat>
          <div class="list g-ls">
            <div class="list-item g-it">
              <button class="g-o" data-flat>
                <span class="g-rc">
                  <span class="g-rt" data-flat>alpha</span>
                  <span class="g-rd" data-flat>Description</span>
                  <span class="g-rm" data-flat>Updated today</span>
                </span>
              </button>
              <button data-action="github-overflow" data-flat></button>
            </div>
          </div>
        </div>
        <div class="g-er">Error</div>
        <strong class="g-code">ABCD</strong>
      </div>
    `;
    window.document.body.append(page);

    for (const node of page.querySelectorAll('[data-flat]')) {
      assert.equal(
        window.getComputedStyle(node).color,
        text,
        `${node.tagName}.${node.className}`,
      );
    }
    for (const selector of ['.g-er', '.g-code']) {
      const popup = window.getComputedStyle(page.querySelector(selector));
      assert.equal(popup.color, surface);
      assert.equal(popup.background, text);
    }
  }
});

test('repository rows show an icon for their kind', async () => {
  const harness = createHarness({ signedIn: true });
  harness.plugin.getRepositories = async () =>
    [
      { name: 'plain' },
      { name: 'forked', fork: true },
      { name: 'secret', fork: true, private: true },
    ].map((item, id) => ({ ...item, id, owner: { login: 'octocat' } }));
  await withSourceModule(
    'githubPage.js',
    harness.globals,
    async ({ GitHubPage }) => {
      const githubPage = installPage(harness, GitHubPage);
      await githubPage.open();
      await settle(4);
      const icons = [...harness.page.querySelectorAll('.g-m .g-o > .g-ri')];
      assert.deepEqual(
        icons.map((icon) => icon.dataset.icon),
        ['repository', 'fork', 'private'],
      );
      for (const icon of icons) {
        assert.equal(icon.getAttribute('aria-hidden'), 'true');
        assert.notEqual(icon.querySelector('svg path'), null);
      }
      githubPage.destroy();
    },
  );
});

test('repository rows and details show the owner avatar once it loads', async () => {
  const harness = createHarness({ signedIn: true });
  harness.plugin.getRepositories = async () =>
    [
      ['safe', 'https://avatars.githubusercontent.com/u/1?v=4'],
      ['unsafe', 'https://example.com/avatar.png'],
    ].map(([name, avatar_url], id) => ({
      id,
      name,
      owner: { avatar_url, login: 'octocat', type: 'User' },
    }));
  await withSourceModule(
    'githubPage.js',
    harness.globals,
    async ({ GitHubPage }) => {
      const githubPage = installPage(harness, GitHubPage);
      await githubPage.open();
      await settle(4);
      const [safe, unsafe] = harness.page.querySelectorAll('.g-m .g-ri');
      assert.notEqual(safe.querySelector('svg'), null);
      const images = harness.createdImages.filter((image) =>
        image.classList.contains('g-rv'),
      );
      assert.notEqual(images.length, 0);
      for (const image of images)
        assert.equal(
          new URL(image.src).hostname,
          'avatars.githubusercontent.com',
        );
      for (const image of images)
        image.dispatchEvent(new harness.window.Event('load'));
      assert.notEqual(safe.querySelector('img.g-ru'), null);
      assert.equal(safe.querySelector('svg'), null);
      assert.notEqual(unsafe.querySelector('svg'), null);

      findButton(harness.page, 'safe').click();
      await settle(4);
      assert.notEqual(harness.page.querySelector('.g-d .g-dt > .g-ri'), null);
      githubPage.destroy();
    },
  );
});

test('workspace uses only Acode-supported icon classes', () => {
  const source = fs.readFileSync(
    path.join(__dirname, '..', 'src', 'githubPage.js'),
    'utf8',
  );
  const unsupportedTokens = [
    'call_split',
    'insert_drive_file',
    'sync',
    'delete_sweep',
    'open_in_new',
    'hourglass_empty',
    'chevron_right',
  ];
  const supported = [
    'share',
    'document-text',
    'input',
    'cached',
    'delete_outline',
    'launchopen_in_new',
    'historyrestore',
    'vpn_key',
  ];

  for (const icon of unsupportedTokens)
    assert.doesNotMatch(source, new RegExp(`\\b${icon}\\b`));
  for (const icon of ['description', 'login', 'key'])
    assert.doesNotMatch(source, new RegExp(`['"]${icon}['"]`));
  for (const icon of supported)
    assert.match(source, new RegExp(`\\b${icon}\\b`));
});

function installPage(harness, GitHubPage) {
  const githubPage = new GitHubPage({
    config: harness.config,
    plugin: harness.plugin,
  });
  githubPage.install(harness.page);
  return githubPage;
}

function createHarness({
  avatarUrl = null,
  signedIn = false,
  wide = false,
} = {}) {
  const window = new Window({ url: 'https://acode.local' });
  const createdImages = [];
  const createElement = window.document.createElement.bind(window.document);
  window.document.createElement = (tagName, options) => {
    const node = createElement(tagName, options);
    if (tagName === 'img') createdImages.push(node);
    return node;
  };
  const copied = [];
  const opened = [];
  const openedFiles = [];
  const openedFolders = [];
  const deletedGists = [];
  const accountPages = [];
  const menus = [];
  let patPrompts = 0;
  let accountGeneration = 0;
  let nextTimer = 1;
  const countdowns = new Set();
  const calls = {
    gists: 0,
    installations: 0,
    repositories: 0,
    repositoryAccessRefresh: 0,
  };
  const actionIds = new Map();
  let sidebarRequests = 0;
  let account = signedIn
    ? {
        avatarUrl,
        id: 1,
        kind: 'github-app',
        login: 'octocat',
      }
    : null;
  const page = createPage(window);
  const plugin = {
    NEW: 'NEW',
    cancelSignIn() {},
    clearCache() {},
    async getAccount() {
      return account;
    },
    async getBranches() {
      return [
        { name: 'main' },
        { name: 'dependabot/npm_and_yarn/plugin-transform-runtime-8.0.1' },
      ];
    },
    async getGistFiles() {
      return ['notes.md'];
    },
    async getGists() {
      calls.gists += 1;
      return [
        {
          description: 'Notes',
          files: { 'notes.md': { filename: 'notes.md' } },
          id: 'gist-1',
        },
      ];
    },
    async getInstallations() {
      calls.installations += 1;
      return [
        {
          account: { login: 'octocat' },
          html_url: 'https://github.com/settings/installations/1',
          id: 1,
        },
      ];
    },
    async getRepositories() {
      calls.repositories += 1;
      return [
        {
          default_branch: 'main',
          id: 1,
          name: 'alpha',
          owner: { login: 'octocat' },
          visibility: 'private',
        },
        {
          default_branch: 'trunk',
          id: 2,
          name: 'beta',
          owner: { login: 'acode' },
          visibility: 'public',
        },
      ];
    },
    async deleteGistById(id) {
      deletedGists.push(id);
      return true;
    },
    openGistFileEntry(id, filename) {
      openedFiles.push([id, filename]);
    },
    async openRepoAsFolder(owner, repository, branch) {
      openedFolders.push([owner, repository, branch]);
    },
    async promptForPersonalAccessToken() {
      patPrompts += 1;
      return false;
    },
    refreshRepositoryAccess() {
      calls.repositoryAccessRefresh += 1;
    },
    startupError: null,
    get accountGeneration() {
      return accountGeneration;
    },
  };
  const harness = {
    calls,
    config: {
      installUrl: 'https://github.com/apps/acode/installations/new',
    },
    copied,
    createdImages,
    globals: {
      CSS: { escape: (value) => value },
      acode: {
        async confirm() {
          return true;
        },
        require(name) {
          if (name === 'sidebarApps') sidebarRequests += 1;
          if (name === 'contextMenu') return createContextMenu;
          if (name === 'page') {
            return (title) => {
              const stacked = createPage(window);
              stacked.settitle(title);
              accountPages.push(stacked);
              return stacked;
            };
          }
          if (name === 'actionStack') {
            return {
              has(id) {
                return actionIds.has(id);
              },
              push(value) {
                actionIds.set(value.id, value);
              },
              remove(id) {
                actionIds.delete(id);
              },
            };
          }
          return undefined;
        },
      },
      cordova: {
        plugins: {
          clipboard: {
            copy(value) {
              copied.push(value);
            },
          },
        },
      },
      document: window.document,
      innerHeight: 800,
      innerWidth: wide ? 900 : 390,
      localStorage: window.localStorage,
      matchMedia() {
        return {
          addEventListener() {},
          matches: wide,
          removeEventListener() {},
        };
      },
      navigator: window.navigator,
      requestAnimationFrame(callback) {
        callback();
      },
      clearInterval(timer) {
        countdowns.delete(timer);
      },
      setInterval() {
        const timer = nextTimer;
        nextTimer += 1;
        countdowns.add(timer);
        return timer;
      },
      system: {
        openInBrowser(url) {
          opened.push(url);
        },
      },
    },
    opened,
    deletedGists,
    openedFiles,
    openedFolders,
    accountPages,
    get accountPage() {
      return accountPages.at(-1);
    },
    actionIds,
    menus,
    page,
    plugin,
    get patPrompts() {
      return patPrompts;
    },
    get activeCountdowns() {
      return countdowns.size;
    },
    setAccount(value) {
      account = value;
      accountGeneration += 1;
    },
    get sidebarRequests() {
      return sidebarRequests;
    },
    window,
  };
  return harness;

  function createContextMenu(options) {
    const menu = window.document.createElement('ul');
    menu.items = options.items;
    menu.showCalls = 0;
    menu.show = () => {
      menu.showCalls += 1;
      window.document.body.append(menu);
    };
    menu.hide = () => {
      options.onhide?.();
      menu.remove();
    };
    menu.select = (value) => {
      menu.hide();
      options.onselect?.(value);
    };
    menus.push(menu);
    return menu;
  }
}

// Returns whether the page claimed the gesture instead of letting it scroll.
function pullDown(
  harness,
  {
    beforeEnd,
    beforeMove,
    end = 'touchend',
    page = harness.page,
    pane = '.g-m',
    wobble,
    x = 0,
    y = 200,
  } = {},
) {
  const target = page.querySelector(pane);
  const touch = (type, touches) => {
    const event = new harness.window.Event(type, {
      bubbles: true,
      cancelable: true,
    });
    event.touches = touches;
    target.dispatchEvent(event);
    return event.defaultPrevented;
  };
  touch('touchstart', [{ clientX: 100, clientY: 300 }]);
  if (wobble) {
    touch('touchmove', [{ clientX: 100 + wobble.x, clientY: 300 + wobble.y }]);
  }
  beforeMove?.(target);
  const claimed = touch('touchmove', [{ clientX: 100 + x, clientY: 300 + y }]);
  beforeEnd?.(target);
  touch(end, []);
  return claimed;
}

function createPage(window) {
  const page = window.document.createElement('wc-page');
  const header = window.document.createElement('header');
  const pageEvents = new Map();
  let lead = window.document.createElement('span');
  lead.className = 'icon arrow_back';
  lead.dataset.action = 'go-back';
  const titleElement = window.document.createElement('span');
  titleElement.className = 'text';
  const tail = window.document.createElement('span');
  tail.className = 'tail';
  header.append(lead, titleElement, tail);
  const main = window.document.createElement('main');
  main.className = 'main';
  page.append(header, main);
  page.showCalls = 0;
  page.hideCalls = 0;
  page.header = header;
  page.body = main;
  page.settitle = (title) => {
    page.dataset.title = title;
    header.querySelector(':scope > .text').textContent = title;
  };
  page.on = (name, listener) => {
    if (!pageEvents.has(name)) pageEvents.set(name, new Set());
    pageEvents.get(name).add(listener);
  };
  page.off = (name, listener) => {
    pageEvents.get(name)?.delete(listener);
  };
  page.show = () => {
    page.showCalls += 1;
    window.document.body.append(page);
  };
  page.hide = () => {
    page.hideCalls += 1;
    page.onhide?.();
    page.remove();
    page.emit('hide');
  };
  page.emit = (name) => {
    for (const listener of pageEvents.get(name) || []) listener.call(page);
  };
  lead.onclick = () => page.hide();
  Object.defineProperty(page, 'lead', {
    get() {
      return lead;
    },
    set(value) {
      lead.replaceWith(value);
      lead = value;
    },
  });
  return page;
}

function findButton(container, text) {
  return (
    [...container.querySelectorAll('button')].find((button) =>
      button.textContent.trim().includes(text),
    ) || null
  );
}

async function settle(count = 2) {
  for (let index = 0; index < count; index += 1) {
    await new Promise((resolve) => setImmediate(resolve));
  }
}

function deferred() {
  let reject;
  let resolve;
  const promise = new Promise((resolveValue, rejectValue) => {
    resolve = resolveValue;
    reject = rejectValue;
  });
  return { promise, reject, resolve };
}

function repository(name, owner, id) {
  return {
    default_branch: 'main',
    id,
    name,
    owner: { login: owner },
    visibility: 'private',
  };
}
