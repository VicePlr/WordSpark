      (function () {
        var SUPABASE_URL_FALLBACK = 'https://wukapojcmrkcrhexgzfy.supabase.co';
        var SUPABASE_KEY_FALLBACK = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Ind1a2Fwb2pjbXJrY3JoZXhnemZ5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzg1MzYyMDksImV4cCI6MjA5NDExMjIwOX0.C_9l5urLfw3HepLsCGjhHKOjcuary0_5o1RED0sUAWc';
        var mode = 'login';
        function text(id, value) {
          var el = document.getElementById(id);
          if (el) el.textContent = value;
        }
        function cls(id, active) {
          var el = document.getElementById(id);
          if (el) el.classList.toggle('active', active);
        }
        function standaloneSetAuthMode(nextMode) {
          mode = nextMode === 'register' ? 'register' : 'login';
          var isLogin = mode === 'login';
          document.body.dataset.authMode = mode;
          text('auth-title', isLogin ? 'Welcome back' : 'Create account');
          text('auth-subtitle', isLogin ? 'Enter your credentials to access your account' : 'Create an account to save your progress');
          text('auth-submit', isLogin ? 'Sign In' : 'Sign Up');
          text('auth-toggle-text', isLogin ? "Don't have an account?" : 'Already have an account?');
          text('auth-toggle-link', isLogin ? 'Sign Up' : 'Sign In');
          text('auth-tab-login', 'Sign In');
          text('auth-tab-register', 'Sign Up');
          cls('auth-tab-login', isLogin);
          cls('auth-tab-register', !isLogin);
          var password = document.getElementById('auth-password');
          if (password) {
            password.placeholder = isLogin ? '••••••••' : 'Password (min 6 characters)';
            password.autocomplete = isLogin ? 'current-password' : 'new-password';
          }
          var err = document.getElementById('auth-error');
          if (err) err.className = 'auth-error';
          window.__authModeFallback = mode;
        }
        function showStandaloneAuthMessage(message, type) {
          var err = document.getElementById('auth-error');
          if (err) {
            err.textContent = message;
            err.className = 'auth-error show' + (type === 'info' ? ' info' : '');
          }
        }
        function standaloneAuthRedirectTo() {
          if (!/^https?:/i.test(window.location.href)) return undefined;
          return window.location.origin + '/index.html';
        }
        function standaloneRootFile(file) {
          return /^https?:/i.test(window.location.href) ? window.location.origin + '/' + file : file;
        }
        async function standaloneGetUser(accessToken) {
          var res = await fetch(SUPABASE_URL_FALLBACK + '/auth/v1/user', {
            headers: {
              apikey: SUPABASE_KEY_FALLBACK,
              Authorization: 'Bearer ' + accessToken
            }
          });
          var textBody = await res.text();
          var data = textBody ? JSON.parse(textBody) : null;
          if (!res.ok) throw new Error((data && (data.error_description || data.msg || data.message || data.error)) || 'Could not load account.');
          return data;
        }
        async function standaloneHandleOAuthCallback() {
          var hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
          var query = new URLSearchParams(window.location.search);
          var error = hash.get('error_description') || hash.get('error') || query.get('error_description') || query.get('error');
          if (error) {
            showStandaloneAuthMessage(error, 'error');
            return null;
          }
          var accessToken = hash.get('access_token');
          if (!accessToken) return null;
          var user = await standaloneGetUser(accessToken);
          var expiresIn = Number(hash.get('expires_in') || 3600);
          var session = {
            access_token: accessToken,
            refresh_token: hash.get('refresh_token') || '',
            expires_in: expiresIn,
            expires_at: Math.floor(Date.now() / 1000) + expiresIn,
            token_type: hash.get('token_type') || 'bearer',
            provider_token: hash.get('provider_token') || undefined,
            user: user
          };
          localStorage.setItem('wordspark-auth-session', JSON.stringify(session));
          window.history.replaceState(null, document.title, window.location.pathname + window.location.search);
          return session;
        }
        function storedStandaloneSession() {
          try {
            var session = JSON.parse(localStorage.getItem('wordspark-auth-session') || 'null');
            if (!session || !session.access_token) return null;
            if (session.expires_at && session.expires_at < Math.floor(Date.now() / 1000)) return null;
            return session;
          } catch (err) {
            return null;
          }
        }
        function enterStandaloneApp(session) {
          var page = window.location.pathname.split('/').pop().toLowerCase() || 'index.html';
          if (page === 'login.html') {
            window.location.href = standaloneRootFile('index.html');
            return;
          }
          window.__wordsparkForceEnterHome(session);
        }
        window.__wordsparkForceEnterHome = window.__wordsparkForceEnterHome || function (session) {
          var authPage = document.getElementById('page-auth');
          var homePage = document.getElementById('page-home');
          if (authPage) authPage.classList.remove('visible');
          if (homePage) homePage.classList.add('visible');
          var loginButton = document.getElementById('btn-login');
          var logoutHomeButton = document.getElementById('btn-logout-home');
          var currentUsername = document.getElementById('current-username');
          var userMenu = document.getElementById('user-menu');
          var userEmail = document.getElementById('user-email');
          if (loginButton) loginButton.style.display = 'none';
          if (logoutHomeButton) logoutHomeButton.style.display = 'none';
          if (userMenu) userMenu.style.display = 'flex';
          if (userEmail) userEmail.textContent = (session && session.user && session.user.email) || '';
          if (currentUsername && session && session.user && session.user.email) {
            currentUsername.style.display = '';
            currentUsername.textContent = session.user.email.split('@')[0] || session.user.email;
            currentUsername.title = session.user.email;
          }
          if (typeof window.showPage === 'function') window.showPage('home');
          if (typeof window.renderGrid === 'function') window.renderGrid();
          if (typeof window.updateHeaderAuth === 'function') window.updateHeaderAuth();
        };
        function openById(id) {
          var el = document.getElementById(id);
          if (el) el.classList.add('open');
        }
        function standaloneHomeAction(action, event) {
          if (event) event.preventDefault();
          if (action === 'settings') {
            var menu = document.getElementById('settings-menu');
            if (menu) menu.classList.toggle('open');
            return;
          }
          if (action === 'folder') {
            var input = document.getElementById('folder-name-input');
            if (input) input.value = '';
            openById('modal-folder');
            setTimeout(function () { if (input) input.focus(); }, 50);
            return;
          }
          if (action === 'set') {
            var setInput = document.getElementById('set-name-input');
            if (setInput) setInput.value = '';
            openById('modal-set');
            setTimeout(function () { if (setInput) setInput.focus(); }, 50);
            return;
          }
          if (action === 'quiz') {
            openById('modal-quiz-launcher');
          }
        }
        function closeStandaloneModal(modal) {
          if (modal) modal.classList.remove('open');
        }
        function standaloneDataKey() {
          var session = storedStandaloneSession();
          return session && session.user && session.user.id ? 'vv3:user:' + session.user.id : 'vv3:guest';
        }
        function readStandaloneDb() {
          try {
            var key = standaloneDataKey();
            var db = JSON.parse(localStorage.getItem(key) || (key === 'vv3:guest' ? localStorage.getItem('vv3') : null) || 'null') || {};
            return {
              sets: Array.isArray(db.sets) ? db.sets : [],
              folders: Array.isArray(db.folders) ? db.folders : []
            };
          } catch (err) {
            return { sets: [], folders: [] };
          }
        }
        function writeStandaloneDb(db) {
          localStorage.setItem(standaloneDataKey(), JSON.stringify(db));
        }
        function standaloneUid() {
          return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
        }
        function standaloneSaveFolder() {
          var input = document.getElementById('folder-name-input');
          var name = input ? input.value.trim() : '';
          if (!name) return;
          var db = readStandaloneDb();
          db.folders.push({ id: standaloneUid(), name: name });
          writeStandaloneDb(db);
          closeStandaloneModal(document.getElementById('modal-folder'));
          if (window.__wordsparkAppReady && typeof window.renderGrid === 'function') window.renderGrid();
          else window.location.reload();
        }
        function standaloneSaveSet() {
          var input = document.getElementById('set-name-input');
          var name = input ? input.value.trim() : '';
          if (!name) return;
          var db = readStandaloneDb();
          var folder = document.getElementById('set-folder');
          var termLang = document.getElementById('set-term-lang');
          var defLang = document.getElementById('set-def-lang');
          var color = (document.querySelector('.color-swatch.selected') || {}).dataset?.color || 'purple';
          db.sets.push({
            id: standaloneUid(),
            name: name,
            color: color,
            folderId: folder && folder.value ? folder.value : null,
            termLang: termLang ? termLang.value : 'ja',
            defLang: defLang ? defLang.value : 'vi',
            terms: []
          });
          writeStandaloneDb(db);
          closeStandaloneModal(document.getElementById('modal-set'));
          if (window.__wordsparkAppReady && typeof window.renderGrid === 'function') window.renderGrid();
          else window.location.reload();
        }
        function standaloneDeleteFolder() {
          var name = (document.getElementById('del-folder-name') || {}).textContent || '';
          var db = readStandaloneDb();
          var folder = db.folders.find(function (item) { return item.name === name; });
          if (!folder) return;
          db.sets.forEach(function (set) {
            if (set.folderId === folder.id) set.folderId = null;
          });
          db.folders = db.folders.filter(function (item) { return item.id !== folder.id; });
          writeStandaloneDb(db);
          closeStandaloneModal(document.getElementById('modal-delete-folder'));
          window.location.reload();
        }
        function standaloneDeleteSet() {
          var name = (document.getElementById('del-set-name') || {}).textContent || '';
          var db = readStandaloneDb();
          db.sets = db.sets.filter(function (item) { return item.name !== name; });
          writeStandaloneDb(db);
          closeStandaloneModal(document.getElementById('modal-delete'));
          window.location.reload();
        }
        function standaloneLogout() {
          var page = window.location.pathname.split('/').pop().toLowerCase() || 'index.html';
          localStorage.removeItem('wordspark-auth-session');
          Object.keys(localStorage)
            .filter(function (key) { return key.indexOf('sb-') === 0 || key.indexOf('supabase') !== -1; })
            .forEach(function (key) { localStorage.removeItem(key); });
          Object.keys(sessionStorage)
            .filter(function (key) { return key.indexOf('sb-') === 0 || key.indexOf('supabase') !== -1 || key.indexOf('auth-token') !== -1; })
            .forEach(function (key) { sessionStorage.removeItem(key); });
          if (page !== 'login.html') {
            window.location.href = standaloneRootFile('login.html');
            return;
          }
          var userMenu = document.getElementById('user-menu');
          var loginButton = document.getElementById('btn-login');
          var logoutHomeButton = document.getElementById('btn-logout-home');
          var currentUsername = document.getElementById('current-username');
          var homePage = document.getElementById('page-home');
          var setPage = document.getElementById('page-set');
          var authPage = document.getElementById('page-auth');
          if (userMenu) userMenu.style.display = 'none';
          if (loginButton) loginButton.style.display = '';
          if (logoutHomeButton) logoutHomeButton.style.display = 'none';
          if (currentUsername) {
            currentUsername.style.display = 'none';
            currentUsername.textContent = '';
            currentUsername.title = '';
          }
          if (authPage) authPage.classList.add('visible');
          if (homePage) homePage.classList.remove('visible');
          if (setPage) setPage.classList.remove('visible');
          if (typeof window.setAuthMode === 'function') window.setAuthMode('login');
        }
        function standaloneFriendlyError(data, status) {
          var msg = (data && (data.error_description || data.msg || data.message || data.error)) || '';
          if (/weak_password|at least 6/i.test(msg)) return 'Password must be at least 6 characters.';
          if (/already registered|already exists/i.test(msg)) return 'This email is already registered.';
          if (/invalid login credentials/i.test(msg)) return 'Email or password is incorrect.';
          if (/email not confirmed/i.test(msg)) return 'Please confirm your email before signing in.';
          if (/rate limit/i.test(msg)) return 'Supabase email rate limit was reached. Please wait a bit, then try again.';
          if (/smtp|mailer|confirmation/i.test(msg)) return 'Supabase could not send the confirmation email. Check Auth email/SMTP settings.';
          return msg || ('Authentication failed' + (status ? ' (status ' + status + ')' : '') + '.');
        }
        async function standaloneAuthSubmit() {
          var submit = document.getElementById('auth-submit');
          var emailEl = document.getElementById('auth-email');
          var passwordEl = document.getElementById('auth-password');
          var email = emailEl ? emailEl.value.trim() : '';
          var password = passwordEl ? passwordEl.value : '';
          var activeMode = document.querySelector('[data-auth-mode].active');
          var submitMode = (activeMode && activeMode.dataset.authMode) || document.body.dataset.authMode || window.__authModeFallback || mode;
          if (!email || !password) return showStandaloneAuthMessage('Please enter email and password.');
          if (submitMode === 'register' && password.length < 6) return showStandaloneAuthMessage('Password must be at least 6 characters.');
          if (submit) submit.disabled = true;
          showStandaloneAuthMessage(submitMode === 'register' ? 'Creating account...' : 'Signing in...', 'info');
          try {
            var path = submitMode === 'register' ? '/auth/v1/signup' : '/auth/v1/token?grant_type=password';
            var res = await fetch(SUPABASE_URL_FALLBACK + path, {
              method: 'POST',
              headers: {
                apikey: SUPABASE_KEY_FALLBACK,
                Authorization: 'Bearer ' + SUPABASE_KEY_FALLBACK,
                'Content-Type': 'application/json'
              },
              body: JSON.stringify({ email: email, password: password })
            });
            var textBody = await res.text();
            var data = textBody ? JSON.parse(textBody) : null;
            if (!res.ok) {
              return showStandaloneAuthMessage(
                standaloneFriendlyError(data, res.status),
                'error'
              );
            }
            if (submitMode === 'register' && !data.access_token) {
              return showStandaloneAuthMessage(
                'Account created. Check your email to confirm it, then sign in.',
                'info'
              );
            }
            if (data.access_token) {
              var expiresAt = Math.floor(Date.now() / 1000) + Number(data.expires_in || 3600);
              var session = Object.assign({}, data, { expires_at: expiresAt });
              localStorage.setItem('wordspark-auth-session', JSON.stringify(session));
              showStandaloneAuthMessage('Signed in successfully.', 'info');
              enterStandaloneApp(session);
              return;
            }
            showStandaloneAuthMessage('Authentication finished, but no session was returned.', 'error');
          } catch (err) {
            showStandaloneAuthMessage('Cloud login is unavailable. Please check your connection or Supabase settings.', 'error');
          } finally {
            if (submit) submit.disabled = false;
          }
        }
        function standaloneSocialAuth(provider) {
          if (provider !== 'google') return;
          showStandaloneAuthMessage('Opening Google...', 'info');
          var url = new URL(SUPABASE_URL_FALLBACK + '/auth/v1/authorize');
          url.searchParams.set('provider', provider);
          var redirectTo = standaloneAuthRedirectTo();
          if (redirectTo) url.searchParams.set('redirect_to', redirectTo);
          window.location.assign(url.toString());
        }
        window.__standaloneSetAuthMode = standaloneSetAuthMode;
        window.__standaloneAuthSubmit = standaloneAuthSubmit;
        window.__standaloneLogout = standaloneLogout;
        window.__standaloneSocialAuth = standaloneSocialAuth;
        window.handleLogout = window.handleLogout || standaloneLogout;
        window.openLogoutPage = window.openLogoutPage || standaloneLogout;
        window.handleSocialAuth = window.handleSocialAuth || standaloneSocialAuth;
        window.setAuthMode = window.setAuthMode || standaloneSetAuthMode;
        window.toggleAuthMode = window.toggleAuthMode || function () {
          standaloneSetAuthMode(mode === 'login' ? 'register' : 'login');
        };
        document.addEventListener('click', function (event) {
          var modeButton = event.target.closest && event.target.closest('[data-auth-mode]');
          if (modeButton) {
            if (window.__wordsparkAppReady && window.setAuthMode && window.setAuthMode !== standaloneSetAuthMode) return;
            event.preventDefault();
            if (window.setAuthMode && window.setAuthMode !== standaloneSetAuthMode) window.setAuthMode(modeButton.dataset.authMode);
            else standaloneSetAuthMode(modeButton.dataset.authMode);
            return;
          }
          var toggleButton = event.target.closest && event.target.closest('[data-auth-toggle]');
          if (toggleButton) {
            if (window.__wordsparkAppReady && window.toggleAuthMode && window.toggleAuthMode !== standaloneSetAuthMode) return;
            event.preventDefault();
            if (window.toggleAuthMode && window.toggleAuthMode !== standaloneSetAuthMode) window.toggleAuthMode();
            else standaloneSetAuthMode(mode === 'login' ? 'register' : 'login');
            return;
          }
          var socialButton = event.target.closest && event.target.closest('[data-auth-provider]');
          if (socialButton) {
            if (window.__wordsparkAppReady && window.handleSocialAuth && window.handleSocialAuth !== standaloneSocialAuth) return;
            event.preventDefault();
            standaloneSocialAuth(socialButton.dataset.authProvider);
            return;
          }
          var settingsButton = event.target.closest && event.target.closest('.settings-toggle');
          if (settingsButton) {
            event.preventDefault();
            if (typeof window.toggleSettingsMenu === 'function' && window.__wordsparkAppReady) window.toggleSettingsMenu(event);
            else standaloneHomeAction('settings', event);
            return;
          }
          var homeButton = event.target.closest && event.target.closest('.home-menu-btn');
          if (homeButton) {
            event.preventDefault();
            var allHomeButtons = Array.prototype.slice.call(document.querySelectorAll('.home-menu-btn'));
            var index = allHomeButtons.indexOf(homeButton);
            var action = index === 0 ? 'folder' : index === 1 ? 'set' : 'quiz';
            if (action === 'folder' && typeof window.openFolderModal === 'function' && window.__wordsparkAppReady) window.openFolderModal();
            else if (action === 'set' && typeof window.openNewSetModal === 'function' && window.__wordsparkAppReady) window.openNewSetModal();
            else if (action === 'quiz' && typeof window.openQuizLauncher === 'function' && window.__wordsparkAppReady) window.openQuizLauncher();
            else standaloneHomeAction(action, event);
            return;
          }
          var newSetCard = event.target.closest && event.target.closest('.set-new');
          if (newSetCard) {
            event.preventDefault();
            var text = (newSetCard.textContent || '').toLowerCase();
            if (text.indexOf('folder') !== -1) {
              if (typeof window.openFolderModal === 'function' && window.__wordsparkAppReady) window.openFolderModal();
              else standaloneHomeAction('folder', event);
            } else {
              if (typeof window.openNewSetModal === 'function' && window.__wordsparkAppReady) window.openNewSetModal();
              else standaloneHomeAction('set', event);
            }
            return;
          }
          var closeButton = event.target.closest && event.target.closest('.close-btn');
          if (closeButton) {
            event.preventDefault();
            closeStandaloneModal(closeButton.closest('.modal-backdrop'));
            return;
          }
          var cancelButton = event.target.closest && event.target.closest('.modal .btn-ghost');
          if (cancelButton && /cancel/i.test(cancelButton.textContent || '')) {
            event.preventDefault();
            closeStandaloneModal(cancelButton.closest('.modal-backdrop'));
            return;
          }
          var modalSetButton = event.target.closest && event.target.closest('#modal-set-btn');
          if (modalSetButton) {
            if (window.__wordsparkAppReady && typeof window.saveSet === 'function') return;
            event.preventDefault();
            standaloneSaveSet();
            return;
          }
          var createFolderButton = event.target.closest && event.target.closest('#modal-folder .btn-primary');
          if (createFolderButton) {
            if (window.__wordsparkAppReady && typeof window.saveFolder === 'function') return;
            event.preventDefault();
            standaloneSaveFolder();
            return;
          }
          var deleteFolderButton = event.target.closest && event.target.closest('#modal-delete-folder .btn-danger');
          if (deleteFolderButton) {
            if (window.__wordsparkAppReady && typeof window.confirmDeleteFolder === 'function') return;
            event.preventDefault();
            standaloneDeleteFolder();
            return;
          }
          var deleteSetButton = event.target.closest && event.target.closest('#modal-delete .btn-danger');
          if (deleteSetButton) {
            if (window.__wordsparkAppReady && typeof window.confirmDelete === 'function') return;
            event.preventDefault();
            standaloneDeleteSet();
            return;
          }
          var quizStartButton = event.target.closest && event.target.closest('#modal-quiz-launcher .btn-primary');
          if (quizStartButton) {
            event.preventDefault();
            if (typeof window.launchQuizFromHome === 'function' && window.__wordsparkAppReady) window.launchQuizFromHome();
            else closeStandaloneModal(document.getElementById('modal-quiz-launcher'));
          }
        }, true);
        document.addEventListener('submit', function (event) {
          if (event.target && event.target.id === 'auth-form') {
            if (window.__wordsparkAppReady && typeof window.handleAuth === 'function') return;
            event.preventDefault();
            if (typeof window.handleAuth === 'function') {
              window.handleAuth();
            } else {
              standaloneAuthSubmit();
            }
          }
        }, true);
        document.addEventListener('click', function (event) {
          var submitButton = event.target.closest && event.target.closest('[data-auth-submit]');
          if (!submitButton) return;
          if (window.__wordsparkAppReady && typeof window.handleAuth === 'function') return;
          event.preventDefault();
          if (typeof window.handleAuth === 'function') {
            window.handleAuth();
          } else {
            standaloneAuthSubmit();
          }
        }, true);
        document.addEventListener('DOMContentLoaded', function () {
          var page = window.location.pathname.split('/').pop().toLowerCase() || 'index.html';
          standaloneHandleOAuthCallback()
            .then(function (oauthSession) {
              var session = oauthSession || storedStandaloneSession();
              if (page === 'login.html') {
                if (session) window.location.href = standaloneRootFile('index.html');
                return;
              }
              if (session && window.__wordsparkAppReady) enterStandaloneApp(session);
            })
            .catch(function (err) {
              showStandaloneAuthMessage((err && err.message) || 'Cloud login is unavailable. Please check your connection or Supabase settings.', 'error');
            });
        });
      })();
