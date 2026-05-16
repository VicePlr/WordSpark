    // ===== SUPABASE =====
    const SUPABASE_URL = 'https://wukapojcmrkcrhexgzfy.supabase.co';
    const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Ind1a2Fwb2pjbXJrY3JoZXhnemZ5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzg1MzYyMDksImV4cCI6MjA5NDExMjIwOX0.C_9l5urLfw3HepLsCGjhHKOjcuary0_5o1RED0sUAWc';
    const hasSupabaseSdk = Boolean(window.supabase?.createClient);
    const AUTH_SESSION_KEY = 'wordspark-auth-session';
    function decodeJwtPayload(token) {
      try {
        const payload = token.split('.')[1];
        if (!payload) return null;
        const base64 = payload.replace(/-/g, '+').replace(/_/g, '/');
        const json = decodeURIComponent(atob(base64).split('').map(char => {
          return '%' + ('00' + char.charCodeAt(0).toString(16)).slice(-2);
        }).join(''));
        return JSON.parse(json);
      } catch {
        return null;
      }
    }
    function userFromAccessToken(accessToken) {
      const payload = decodeJwtPayload(accessToken);
      if (!payload?.sub) return null;
      const metadata = payload.user_metadata || {};
      return {
        id: payload.sub,
        aud: payload.aud,
        role: payload.role,
        email: payload.email || metadata.email || '',
        phone: payload.phone || '',
        app_metadata: payload.app_metadata || {},
        user_metadata: metadata
      };
    }
    function storeOAuthHashSession(hashParams, user) {
      const accessToken = hashParams.get('access_token');
      if (!accessToken) return null;
      const expiresIn = Number(hashParams.get('expires_in') || 3600);
      const session = {
        access_token: accessToken,
        refresh_token: hashParams.get('refresh_token') || '',
        expires_in: expiresIn,
        expires_at: Number(hashParams.get('expires_at')) || Math.floor(Date.now() / 1000) + expiresIn,
        token_type: hashParams.get('token_type') || 'bearer',
        provider_token: hashParams.get('provider_token') || undefined,
        user: user || userFromAccessToken(accessToken)
      };
      localStorage.setItem(AUTH_SESSION_KEY, JSON.stringify(session));
      return session;
    }
    function loadStoredAuthSession() {
      try {
        const session = JSON.parse(localStorage.getItem(AUTH_SESSION_KEY) || 'null');
        if (!session?.access_token || !session?.user) return null;
        if (session.expires_at && session.expires_at < Math.floor(Date.now() / 1000)) return null;
        return session;
      } catch {
        return null;
      }
    }
    function createSupabaseRestClient() {
      const authHeaders = token => ({
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${token || SUPABASE_KEY}`
      });
      const jsonHeaders = token => ({
        ...authHeaders(token),
        'Content-Type': 'application/json'
      });
      const readJson = async res => {
        const text = await res.text();
        if (!text) return null;
        try { return JSON.parse(text); } catch { return { message: text }; }
      };
      const apiError = data => {
        const err = new Error(data?.error_description || data?.msg || data?.message || data?.error || 'Cloud request failed.');
        err.details = data;
        return err;
      };
      const storeSession = session => {
        if (!session?.access_token) return;
        const expiresAt = session.expires_at || Math.floor(Date.now() / 1000) + Number(session.expires_in || 3600);
        localStorage.setItem(AUTH_SESSION_KEY, JSON.stringify({ ...session, expires_at: expiresAt }));
      };
      const loadSession = () => {
        try { return JSON.parse(localStorage.getItem(AUTH_SESSION_KEY) || 'null'); } catch { return null; }
      };
      const normalizeAuthSession = data => {
        if (!data?.access_token) return null;
        return {
          access_token: data.access_token,
          refresh_token: data.refresh_token,
          expires_in: data.expires_in,
          expires_at: data.expires_at || Math.floor(Date.now() / 1000) + Number(data.expires_in || 3600),
          token_type: data.token_type || 'bearer',
          user: data.user
        };
      };
      const authPost = async (path, body) => {
        try {
          const res = await fetch(`${SUPABASE_URL}${path}`, {
            method: 'POST',
            headers: jsonHeaders(),
            body: JSON.stringify(body)
          });
          const data = await readJson(res);
          if (!res.ok) {
            const err = apiError(data);
            err.status = res.status;
            return { data: null, error: err };
          }
          return { data, error: null };
        } catch (err) {
          return { data: null, error: err };
        }
      };
      const authGetUser = async token => {
        try {
          const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
            headers: authHeaders(token)
          });
          const data = await readJson(res);
          return res.ok ? { data, error: null } : { data: null, error: apiError(data) };
        } catch (err) {
          return { data: null, error: err };
        }
      };
      const getValidSession = async () => {
        const session = loadSession();
        if (!session?.access_token) return null;
        const now = Math.floor(Date.now() / 1000);
        if (!session.expires_at || session.expires_at > now + 60 || !session.refresh_token) return session;
        const refreshed = await authPost('/auth/v1/token?grant_type=refresh_token', { refresh_token: session.refresh_token });
        if (refreshed.error) {
          localStorage.removeItem(AUTH_SESSION_KEY);
          return null;
        }
        const nextSession = normalizeAuthSession(refreshed.data);
        storeSession(nextSession);
        return nextSession;
      };
      return {
        auth: {
          getSession: async () => {
            const session = await getValidSession();
            return { data: { session }, error: null };
          },
          onAuthStateChange: () => ({ data: { subscription: { unsubscribe() { } } } }),
          signInWithPassword: async ({ email, password }) => {
            const result = await authPost('/auth/v1/token?grant_type=password', { email, password });
            if (result.error) return result;
            const session = normalizeAuthSession(result.data);
            storeSession(session);
            return { data: { session, user: session?.user || null }, error: null };
          },
          signUp: async ({ email, password, options } = {}) => {
            const redirectTo = options?.emailRedirectTo;
            const path = redirectTo ? `/auth/v1/signup?redirect_to=${encodeURIComponent(redirectTo)}` : '/auth/v1/signup';
            const result = await authPost(path, { email, password });
            if (result.error) return result;
            const session = normalizeAuthSession(result.data);
            storeSession(session);
            return { data: { session, user: result.data?.user || session?.user || null }, error: null };
          },
          signInWithOAuth: async ({ provider, options } = {}) => {
            if (provider !== 'google') {
              return { data: null, error: new Error('Unsupported login provider.') };
            }
            const redirectTo = options?.redirectTo || authRedirectTo();
            const url = new URL(`${SUPABASE_URL}/auth/v1/authorize`);
            url.searchParams.set('provider', provider);
            if (redirectTo) url.searchParams.set('redirect_to', redirectTo);
            window.location.assign(url.toString());
            return { data: { provider, url: url.toString() }, error: null };
          },
          exchangeOAuthSessionFromUrl: async () => {
            const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
            const queryParams = new URLSearchParams(window.location.search);
            const error = hashParams.get('error_description') || hashParams.get('error') || queryParams.get('error_description') || queryParams.get('error');
            if (error) return { data: { session: null }, error: new Error(error) };
            const accessToken = hashParams.get('access_token');
            if (!accessToken) return { data: { session: null }, error: null };
            const userResult = await authGetUser(accessToken);
            if (userResult.error) return { data: { session: null }, error: userResult.error };
            const expiresIn = Number(hashParams.get('expires_in') || 3600);
            const session = {
              access_token: accessToken,
              refresh_token: hashParams.get('refresh_token') || '',
              expires_in: expiresIn,
              expires_at: Math.floor(Date.now() / 1000) + expiresIn,
              token_type: hashParams.get('token_type') || 'bearer',
              provider_token: hashParams.get('provider_token') || undefined,
              user: userResult.data
            };
            storeSession(session);
            window.history.replaceState(null, document.title, window.location.pathname + window.location.search);
            return { data: { session, user: userResult.data }, error: null };
          },
          signOut: async () => {
            localStorage.removeItem(AUTH_SESSION_KEY);
            return { error: null };
          }
        },
        from: table => ({
          upsert: async row => {
            try {
              const session = await getValidSession();
              if (!session?.access_token) return { error: new Error('Missing auth session.') };
              const res = await fetch(`${SUPABASE_URL}/rest/v1/${table}`, {
                method: 'POST',
                headers: {
                  ...jsonHeaders(session.access_token),
                  Prefer: 'resolution=merge-duplicates'
                },
                body: JSON.stringify(row)
              });
              const data = await readJson(res);
              return res.ok ? { data, error: null } : { data: null, error: apiError(data) };
            } catch (err) {
              return { data: null, error: err };
            }
          },
          select: () => ({
            eq: (column, value) => ({
              single: async () => {
                try {
                  const session = await getValidSession();
                  if (!session?.access_token) return { data: null, error: new Error('Missing auth session.') };
                  const query = `select=data,updated_at&${encodeURIComponent(column)}=eq.${encodeURIComponent(value)}`;
                  const res = await fetch(`${SUPABASE_URL}/rest/v1/${table}?${query}`, {
                    headers: {
                      ...authHeaders(session.access_token),
                      Accept: 'application/vnd.pgrst.object+json'
                    }
                  });
                  const data = await readJson(res);
                  if (res.status === 406 || data?.code === 'PGRST116') return { data: null, error: { code: 'PGRST116' } };
                  return res.ok ? { data, error: null } : { data: null, error: apiError(data) };
                } catch (err) {
                  return { data: null, error: err };
                }
              }
            })
          })
        })
      };
    }
    const supabaseClient = hasSupabaseSdk
      ? (() => {
        const client = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
          auth: {
            detectSessionInUrl: false,
            persistSession: true,
            autoRefreshToken: true
          }
        });
        client.auth.exchangeOAuthSessionFromUrl = async () => {
          const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
          const queryParams = new URLSearchParams(window.location.search);
          const error = hashParams.get('error_description') || hashParams.get('error') || queryParams.get('error_description') || queryParams.get('error');
          if (error) return { data: { session: null }, error: new Error(error) };
          const accessToken = hashParams.get('access_token');
          if (accessToken && typeof client.auth.setSession === 'function') {
            const result = await client.auth.setSession({
              access_token: accessToken,
              refresh_token: hashParams.get('refresh_token') || ''
            });
            const session = result.data?.session || storeOAuthHashSession(hashParams, result.data?.user);
            window.history.replaceState(null, document.title, window.location.pathname);
            return result.error && !session
              ? result
              : { data: { session, user: session?.user || result.data?.user || null }, error: null };
          }
          const code = queryParams.get('code');
          if (!code || typeof client.auth.exchangeCodeForSession !== 'function') return { data: { session: null }, error: null };
          const result = await client.auth.exchangeCodeForSession(code);
          if (!result.error) window.history.replaceState(null, document.title, window.location.pathname);
          return result;
        };
        return client;
      })()
      : createSupabaseRestClient();
    let currentUser = null;
    let authMode = 'login';
    let syncTimeout = null;
    let isLoggingOut = false;
    const ROUTES = {
      home: 'index.html',
      login: 'login.html'
    };
    const EXTERNAL_LOGIN_URL = 'https://wordspark-vice.great-site.net/login.html';
    function rootFile(file) {
      if (!/^https?:/i.test(window.location.href)) return file;
      return `${window.location.origin}/${file}`;
    }

    function currentRoute() {
      const page = window.location.pathname.split('/').pop().toLowerCase() || ROUTES.home;
      if (page === ROUTES.login) return 'login';
      return 'home';
    }

    function setRoute(route) {
      const page = window.location.pathname.split('/').pop().toLowerCase() || ROUTES.home;
      if (page === route) return;
      window.location.href = rootFile(route);
    }

    // AUTH UI
    function showAuthPage({ updateRoute = true } = {}) {
      if (updateRoute) setRoute(ROUTES.login);
      document.querySelectorAll('.page').forEach(p => p.classList.remove('visible'));
      document.getElementById('page-auth').classList.add('visible');
      document.getElementById('auth-error').className = 'auth-error';
      document.getElementById('auth-email').value = '';
      document.getElementById('auth-password').value = '';
      document.getElementById('btn-login').style.display = 'none';
      document.getElementById('btn-logout-home').style.display = 'none';
      authMode = 'login';
      updateAuthUI();
    }
    function openLoginPage() {
      window.location.href = EXTERNAL_LOGIN_URL;
    }
    function openLogoutPage() {
      document.getElementById('modal-logout').classList.add('open');
    }
    function confirmLogout() {
      closeModal('logout');
      handleLogout({ redirect: true });
    }
    function skipAuth({ updateRoute = true } = {}) {
      if (updateRoute) setRoute(ROUTES.home);
      currentUser = null;
      useStoredDbForCurrentUser();
      updateHeaderAuth();
      document.querySelectorAll('.page').forEach(p => p.classList.remove('visible'));
      document.getElementById('page-home').classList.add('visible');
      document.getElementById('btn-login').style.display = '';
      document.getElementById('btn-logout-home').style.display = 'none';
      renderGrid();
    }
    function toggleAuthMode() {
      setAuthMode(authMode === 'login' ? 'register' : 'login');
    }
    function setAuthMode(mode) {
      authMode = mode === 'register' ? 'register' : 'login';
      document.body.dataset.authMode = authMode;
      window.__authModeFallback = authMode;
      document.getElementById('auth-error').className = 'auth-error';
      updateAuthUI();
    }
    function getAuthMode() {
      const activeMode = document.querySelector('[data-auth-mode].active')?.dataset.authMode;
      const storedMode = document.body.dataset.authMode || window.__authModeFallback;
      authMode = (activeMode || storedMode || authMode) === 'register' ? 'register' : 'login';
      return authMode;
    }
    function bindAuthModeControls() {
      window.setAuthMode = setAuthMode;
      window.toggleAuthMode = toggleAuthMode;
      const handler = e => {
        const modeBtn = e.target.closest?.('[data-auth-mode]');
        if (modeBtn) {
          e.preventDefault();
          setAuthMode(modeBtn.dataset.authMode);
          return;
        }
        const toggleBtn = e.target.closest?.('[data-auth-toggle]');
        if (toggleBtn) {
          e.preventDefault();
          toggleAuthMode();
        }
      };
      document.addEventListener('click', handler);
      document.getElementById('auth-form')?.addEventListener('submit', e => {
        e.preventDefault();
        handleAuth();
      });
      document.getElementById('auth-submit')?.addEventListener('click', e => {
        e.preventDefault();
        handleAuth();
      });
      document.addEventListener('click', e => {
        const socialBtn = e.target.closest?.('[data-auth-provider]');
        if (!socialBtn) return;
        e.preventDefault();
        handleSocialAuth(socialBtn.dataset.authProvider);
      });
    }
    function bindAuthInputs() {
      ['auth-email', 'auth-password'].forEach(id => {
        const input = document.getElementById(id);
        if (!input) return;
        const focusInput = () => {
          input.focus();
          setTimeout(() => input.focus(), 0);
        };
        input.addEventListener('pointerdown', focusInput);
        input.addEventListener('mousedown', focusInput);
        input.addEventListener('click', focusInput);
      });
    }
    function updateAuthUI() {
      const isLogin = authMode === 'login';
      document.body.dataset.authMode = authMode;
      window.__authModeFallback = authMode;
      document.getElementById('auth-title').textContent = isLogin ? t('welcomeBack') : t('createAccount');
      document.getElementById('auth-submit').textContent = isLogin ? t('signIn') : t('signUp');
      document.getElementById('auth-toggle-text').textContent = isLogin ? t('noAccount') : t('haveAccount');
      document.getElementById('auth-toggle-link').textContent = isLogin ? t('signUp') : t('signIn');
      document.getElementById('auth-subtitle').textContent = isLogin ? t('authSubtitleLogin') : t('authSubtitleRegister');
      document.getElementById('auth-password').placeholder = isLogin ? '••••••••' : t('passwordMin');
      document.getElementById('auth-password').autocomplete = isLogin ? 'current-password' : 'new-password';
      document.getElementById('auth-tab-login').classList.toggle('active', isLogin);
      document.getElementById('auth-tab-register').classList.toggle('active', !isLogin);
      document.getElementById('auth-tab-login').textContent = t('signIn');
      document.getElementById('auth-tab-register').textContent = t('signUp');
    }
    function showAuthError(msg, type = 'error') {
      const el = document.getElementById('auth-error');
      el.textContent = msg;
      el.className = 'auth-error show' + (type === 'info' ? ' info' : '');
    }
    function authRedirectTo() {
      if (!/^https?:/i.test(window.location.href)) return undefined;
      return rootFile(ROUTES.home);
    }
    function friendlyAuthError(err) {
      const msg = err?.message || '';
      if (/email not confirmed/i.test(msg)) return t('emailNotConfirmed');
      if (/invalid login credentials/i.test(msg)) return t('invalidLogin');
      if (/user already registered|already registered|already exists/i.test(msg)) return t('emailTaken');
      if (/signup.*disabled|signups.*disabled/i.test(msg)) return t('signupDisabled');
      if (/email rate limit|rate limit/i.test(msg)) return t('emailRateLimit');
      if (/error sending confirmation|smtp|mailer/i.test(msg)) return t('emailSendError');
      if (/failed to fetch|network|load failed|unable to connect/i.test(msg)) return t('authUnavailable');
      return msg || t('authError');
    }
    async function completeAuth(user) {
      currentUser = user;
      useStoredDbForCurrentUser();
      updateHeaderAuth();
      if (currentRoute() === 'login') {
        setRoute(ROUTES.home);
        return;
      }
      window.__wordsparkForceEnterHome?.({ user });
      if (!window.__wordsparkForceEnterHome) {
        showPage('home');
        renderGrid();
      }
      await pullFromCloud();
    }
    async function handleAuth() {
      const mode = getAuthMode();
      const email = document.getElementById('auth-email').value.trim();
      const password = document.getElementById('auth-password').value;
      if (!email || !password) return showAuthError(t('fillEmailPassword'));
      if (mode === 'register' && password.length < 6) return showAuthError(t('passwordTooShort'));
      document.getElementById('auth-submit').disabled = true;
      showAuthError(mode === 'register' ? 'Creating account...' : 'Signing in...', 'info');
      try {
        let result;
        if (mode === 'register') {
          const redirectTo = authRedirectTo();
          result = await supabaseClient.auth.signUp({ email, password, options: redirectTo ? { emailRedirectTo: redirectTo } : undefined });
        } else {
          result = await supabaseClient.auth.signInWithPassword({ email, password });
        }
        if (result.error) {
          result.error._authResult = result;
          throw result.error;
        }
        if (mode === 'register' && result.data?.user?.identities?.length === 0) {
          showAuthError(t('emailTaken'));
          return;
        }
        const session = result.data?.session;
        const user = session?.user || result.data?.user;
        if (mode === 'register' && !session) {
          showAuthError(t('checkEmail'), 'info');
          return;
        }
        if (user) await completeAuth(user);
        else showAuthError(t('authError'));
      } catch (err) {
        showAuthError(friendlyAuthError(err));
      } finally {
        document.getElementById('auth-submit').disabled = false;
      }
    }
    async function handleSocialAuth(provider) {
      if (provider !== 'google') return;
      showAuthError('Opening Google...', 'info');
      try {
        const redirectTo = authRedirectTo();
        const result = await supabaseClient.auth.signInWithOAuth({
          provider,
          options: redirectTo ? { redirectTo } : undefined
        });
        if (result?.error) throw result.error;
      } catch (err) {
        showAuthError(friendlyAuthError(err));
      }
    }
    function clearAuthStorage() {
      localStorage.removeItem(AUTH_SESSION_KEY);
      const isAuthKey = key => {
        const lower = key.toLowerCase();
        return lower.startsWith('sb-') || lower.includes('supabase') || lower.includes('auth-token');
      };
      Object.keys(localStorage)
        .filter(isAuthKey)
        .forEach(key => localStorage.removeItem(key));
      Object.keys(sessionStorage)
        .filter(isAuthKey)
        .forEach(key => sessionStorage.removeItem(key));
    }
    async function handleLogout({ redirect = false } = {}) {
      if (isLoggingOut) return;
      isLoggingOut = true;
      try {
        clearAuthStorage();
        try { await supabaseClient.auth.signOut(); } catch { }
        currentUser = null;
        useStoredDbForCurrentUser();
        updateHeaderAuth();
        if (redirect && currentRoute() !== 'login') {
          window.location.href = EXTERNAL_LOGIN_URL;
          return;
        }
        showAuthPage({ updateRoute: false });
      } finally {
        isLoggingOut = false;
      }
    }
    async function applyRoute() {
      const route = currentRoute();
      if (route === 'login') {
        showAuthPage({ updateRoute: false });
        return;
      }
      // Unauthenticated users on home → redirect to external login
      window.location.href = EXTERNAL_LOGIN_URL;
    }
    window.handleLogout = handleLogout;
    window.openLoginPage = openLoginPage;
    window.openLogoutPage = openLogoutPage;
    window.confirmLogout = confirmLogout;
    function updateHeaderAuth() {
      const menu = document.getElementById('user-menu');
      const btnLogin = document.getElementById('btn-login');
      const btnLogout = document.getElementById('btn-logout');
      const btnLogoutHome = document.getElementById('btn-logout-home');
      const currentUsername = document.getElementById('current-username');
      const activeUser = currentUser || loadStoredAuthSession()?.user || null;
      if (activeUser) {
        currentUser = activeUser;
        const email = activeUser.email || '';
        const username = email.split('@')[0] || email || 'User';
        menu.style.display = 'flex';
        btnLogin.style.display = 'none';
        btnLogoutHome.style.display = 'none';
        if (currentUsername) {
          currentUsername.style.display = '';
          currentUsername.textContent = username;
          currentUsername.title = email;
        }
        document.getElementById('user-email').textContent = email;
        btnLogout.textContent = t('logout');
      } else {
        menu.style.display = 'none';
        btnLogin.style.display = '';
        btnLogoutHome.style.display = 'none';
        if (currentUsername) {
          currentUsername.style.display = 'none';
          currentUsername.textContent = '';
          currentUsername.title = '';
        }
        btnLogin.textContent = t('login');
        btnLogoutHome.textContent = t('logout');
      }
    }

    // DATA SYNC
    const SYNC_TIMEOUT_MS = 12000;
    function withTimeout(promise, message = 'Cloud sync timed out.') {
      let timeoutId;
      const timeout = new Promise((_, reject) => {
        timeoutId = setTimeout(() => reject(new Error(message)), SYNC_TIMEOUT_MS);
      });
      return Promise.race([promise, timeout]).finally(() => clearTimeout(timeoutId));
    }
    function setSyncStatus(text, syncing) {
      const el = document.getElementById('sync-status');
      el.textContent = text;
      el.className = 'sync-status' + (syncing ? ' syncing' : '');
      if (syncing) {
        const token = Date.now().toString();
        el.dataset.syncToken = token;
        setTimeout(() => {
          if (el.dataset.syncToken === token && el.classList.contains('syncing')) {
            setSyncStatus('âœ• ' + t('syncError'), false);
          }
        }, SYNC_TIMEOUT_MS + 1000);
      } else {
        delete el.dataset.syncToken;
      }
    }
    async function pushToCloud() {
      if (!currentUser) return;
      setSyncStatus('⟳ ' + t('syncing'), true);
      try {
        const { error } = await withTimeout(supabaseClient.from('user_data').upsert({
          id: currentUser.id,
          data: { sets: db.sets, folders: db.folders },
          updated_at: new Date().toISOString()
        }));
        if (error) throw error;
        setSyncStatus('✓ ' + t('synced'), false);
      } catch (e) {
        setSyncStatus('✕ ' + t('syncError'), false);
        console.error('Sync push error:', e);
      }
    }
    async function pullFromCloud() {
      if (!currentUser) return;
      setSyncStatus('⟳ ' + t('syncing'), true);
      try {
        const { data, error } = await withTimeout(
          supabaseClient.from('user_data').select('data, updated_at').eq('id', currentUser.id).single()
        );
        if (error && error.code === 'PGRST116') {
          await pushToCloud();
          return;
        }
        if (error) throw error;
        if (data && data.data) {
          const cloudSets = Array.isArray(data.data.sets) ? data.data.sets : [];
          const cloudFolders = Array.isArray(data.data.folders) ? data.data.folders : [];
          if (!cloudSets.length && !cloudFolders.length && (db.sets.length || db.folders.length)) {
            await pushToCloud();
            return;
          }
          db.sets = cloudSets;
          db.folders = cloudFolders;
          db.sets.forEach(s => {
            if (!('folderId' in s)) s.folderId = null;
            if (!Array.isArray(s.terms)) s.terms = [];
          });
          localStorage.setItem(dataStorageKey(), JSON.stringify(db));
          renderGrid();
        }
        setSyncStatus('✓ ' + t('synced'), false);
      } catch (e) {
        setSyncStatus('✕ ' + t('syncError'), false);
        console.error('Sync pull error:', e);
      }
    }
    function debouncedSync() {
      if (!currentUser) return;
      clearTimeout(syncTimeout);
      syncTimeout = setTimeout(pushToCloud, 1500);
    }

    const COLORS = {
      purple: { cls: 'sc-purple', emoji: '📘' }, teal: { cls: 'sc-teal', emoji: '🌿' },
      amber: { cls: 'sc-amber', emoji: '🌟' }, red: { cls: 'sc-red', emoji: '🔥' },
      blue: { cls: 'sc-blue', emoji: '💧' }, pink: { cls: 'sc-pink', emoji: '🌸' },
    };
    const LANGS = {
      auto: 'Auto detect',
      ja: 'Japanese',
      vi: 'Vietnamese',
      en: 'English',
      ko: 'Korean',
      'zh-CN': 'Chinese',
      fr: 'French',
      de: 'German',
      es: 'Spanish'
    };
    const SPEECH_LANGS = { ja: 'ja-JP', vi: 'vi-VN', en: 'en-US', ko: 'ko-KR', 'zh-CN': 'zh-CN', fr: 'fr-FR', de: 'de-DE', es: 'es-ES' };
    const UI_LANG_KEY = 'wordspark-ui-language';
    const UI_TEXT = {
      en: {
        allSets: 'All Sets', mySets: 'My Sets', importSet: 'Import Set', exportAll: 'Export All', importAll: 'Import All', newSet: '+ New Set', newSetPlus: '+ New Set',
        folder: 'Folder', folders: 'folders', foldersHeading: 'Folders', wordSetsHeading: 'Word Sets', newFolder: '+ Folder', newFolderPlus: '+ Folder', folderName: 'Folder name', folderNamePlaceholder: 'e.g. Japanese N5',
        createFolder: 'Create Folder', noFolder: 'No folder', setsInFolder: 'sets', openFolder: 'Open folder',
        quizAction: 'Quiz', createFolderMenu: 'Create folder', createFolderMenuSub: 'Group related sets together.', createSetMenu: 'Create set',
        createSetMenuSub: 'Build a vocabulary set.', quizMenu: 'Quiz', quizMenuSub: 'Pick a set and start practice.', addExistingSets: 'Add existing sets',
        addSetsToFolder: 'Add sets to folder', addSelected: 'Add Selected', noSetsAvailable: 'No available sets to add.', chooseSet: 'Choose set', noQuizSets: 'No sets with at least 2 terms yet.',
        backAllSets: '← All Sets', termsTab: '📚 Terms', quizTab: '🎯 Quiz', rename: '✏ Rename', bulkImport: '⬆ Bulk Import', bulkImportPlain: 'Bulk Import',
        importFile: 'Import File', export: 'Export', addTerm: '+ Add Term', addTermPlus: '+ Add Term', quizSettings: 'Quiz Settings', hideSettings: 'Hide settings', showSettings: 'Show settings',
        prompt: 'Prompt', termToDef: 'Term → Definition', defToTerm: 'Definition → Term', mode: 'Mode', multipleChoice: 'Multiple choice', writeAnswer: 'Write answer', flashcardMode: 'Flashcard', mixedMode: 'Mixed', randomPrompt: 'Random',
        choices: 'Choices', twoChoices: '2 choices', threeChoices: '3 choices', fourChoices: '4 choices', sixChoices: '6 choices', next: 'Next', autoNext: 'Auto next', manualNext: 'Manual next', order: 'Order',
        shuffle: 'Shuffle', setOrder: 'Set order', shuffleAnswers: 'Shuffle answers', on: 'On', off: 'Off', answers: 'Answers', belowQuestion: 'Below question', aboveQuestion: 'Above question', bottomPosition: 'Bottom', inlinePosition: 'Inline', afterSubmitPosition: 'After submit', voice: 'Voice',
        manualPlay: 'Manual play', autoPlayPrompt: 'Auto play prompt', revealAnswer: 'Reveal answer', startQuiz: 'Start Quiz', startQuizArrow: 'Start Quiz →', readyQuiz: 'Ready to quiz?',
        readyQuizSub: 'Add at least 2 terms, then hit Start Quiz.', setName: 'Set name', setNamePlaceholder: 'e.g. Spanish Verbs', termVoice: 'Term voice',
        definitionVoice: 'Definition voice', color: 'Color', createSet: 'Create Set', renameSet: 'Rename Set', save: 'Save', cancel: 'Cancel', addVocabulary: 'Add Vocabulary',
        singleTerm: 'Single Term', translateFrom: 'Translate from', translateTo: 'Translate to', autoTranslate: 'Auto translate', fillDefinition: 'Fill definition from term',
        termPlaceholder: 'Term (e.g. ephemeral)', definition: 'Definition', translate: 'Translate', pasteHint: 'Paste from Word, Excel, Google Docs, etc.',
        importPlaceholder: 'Word 1\tDefinition 1\nWord 2\tDefinition 2', betweenTermDef: 'Between Term and Definition', tab: 'Tab', comma: 'Comma', custom: 'Custom:',
        betweenCards: 'Between Cards', newLine: 'New Line', semicolon: 'Semicolon', preview: 'Preview', cards: 'cards', nothingPreview: 'Nothing to preview yet.',
        deleteSetQuestion: 'Delete Set?', deleteSetWarningBefore: 'This will permanently delete', deleteSetWarningAfter: 'and all its terms.', deleteSet: 'Delete Set',
        noSets: 'No sets yet', createFirstSet: 'Create your first vocabulary set to get started.', term: 'term', terms: 'terms', noTerms: 'No terms yet',
        addTermsHint: 'Add terms manually or import a list.', autoDetect: 'Auto detect', japanese: 'Japanese', vietnamese: 'Vietnamese', english: 'English',
        korean: 'Korean', chinese: 'Chinese', chineseSimplified: 'Chinese (Simplified)', french: 'French', german: 'German', spanish: 'Spanish', japaneseRomaji: 'Japanese Romaji',
        translating: 'Translating...', translated: 'Translated', translationUnavailable: 'Translation unavailable', bothTermDef: 'Please enter both a term and definition.',
        nothingImport: 'Nothing to import. Check your separators.', more: 'more', invalidSet: 'Invalid set data', noTermsFound: 'No terms found',
        importedSet: 'Imported Set', importFileError: 'Could not import this file. Please choose a valid exported set JSON file.',
        noSetsExport: 'There are no sets to export yet.', invalidLibrary: 'Invalid library file', noSetsFound: 'No sets found',
        allSetsImportError: 'Could not import this file. Please choose a valid WordSpark all-sets JSON file.', imported: 'Imported', into: 'into',
        continueQuizQuestion: 'Continue your quiz?', continueQuizSub: 'Pick up where you left off, or start a fresh quiz.', chooseSettings: 'Choose your settings, then start a new quiz.',
        continueQuiz: 'Continue Quiz', startFresh: 'Start Fresh', noSavedQuiz: 'No saved quiz to continue.', savedSetMissing: 'The saved quiz set no longer exists.',
        savedQuizRestoreError: 'That saved quiz could not be restored. Starting fresh.', openSetFirst: 'Open a set before starting a quiz.',
        addTwoTerms: 'Add at least 2 terms to start a quiz!', unknownError: 'Unknown error', couldNotStart: 'Could not start quiz', backSetup: 'Back to Setup',
        noWrongAnswers: 'No wrong answers to review.', voiceUnsupported: 'Voice playback is not supported in this browser.', termVoiceLive: 'Term Voice',
        definitionVoiceLive: 'Definition Voice', autoplay: 'Autoplay', manual: 'Manual', promptOnly: 'Prompt', below: 'Below', above: 'Above', auto: 'Auto',
        backToSetup: 'Back to setup', whatDefinition: 'What is the definition of…', whichTerm: 'Which term matches…', typeAnswer: 'Type your answer', submit: 'Submit',
        yourAnswer: 'Your answer:', correctAnswer: 'Correct answer:', correct: 'Correct!', incorrectHighlighted: 'Incorrect - the correct answer is highlighted above.',
        previousQ: 'Previous (Q)', nextArrow: 'Next (E)', restartR: 'Restart (R)', movingNext: 'Correct! Moving to the next question...',
        incorrectCorrect: 'Incorrect - correct answer:', appearAgain: 'This will appear again after 5 questions.', score: 'Your score',
        correctLabel: 'Correct', wrongLabel: 'Wrong', totalLabel: 'Total', tryAgain: 'Try Again', quizWrong: 'Quiz Wrong Answers', backTerms: 'Back to Terms',
        reviewIncorrect: 'Review incorrect answers', noAnswer: 'No answer', play: 'Play',
        searchPlaceholder: 'Search folders and sets...', sortNewest: 'Newest first', sortOldest: 'Oldest first', sortAZ: 'A → Z', sortZA: 'Z → A', sortMost: 'Most terms',
        renameFolder: 'Rename Folder', deleteFolder: 'Delete Folder', deleteFolderQuestion: 'Delete Folder?',
        deleteFolderWarning: 'This will permanently delete the folder', deleteFolderSetsNote: 'Sets inside will be moved out, not deleted.',
        noFolders: 'No folders yet', dragSetHint: 'Drag sets to folders to organize',
        searchSetsPlaceholder: 'Search sets...',
        settingsTitle: 'Settings',
        languageSetting: 'Language',
        themeSetting: 'Theme',
        darkTheme: 'Dark',
        lightTheme: 'Light',
        quizDefaults: 'Quiz Defaults',
        voiceDefaults: 'Voice Defaults',
        dataSetting: 'Data',
        aboutSetting: 'About',
        ownerSetting: 'Owner',
        versionSetting: 'Version',
        ownershipKicker: 'Exclusive',
        ownershipLead: 'This software is exclusively owned by ',
        ownershipAlias: ', alias ',
        ownershipRights: 'All rights reserved.',
        login: 'Login', logout: 'Logout', signIn: 'Sign in', signUp: 'Sign up',
        welcomeBack: 'Welcome back', createAccount: 'Create account',
        noAccount: "Don't have an account?", haveAccount: 'Already have an account?',
        authSubtitleLogin: 'Enter your credentials to access your account',
        authSubtitleRegister: 'Create an account to save your progress',
        signInGoogle: 'Google',
        password: 'Password', passwordMin: 'Password (min 6 characters)',
        fillEmailPassword: 'Please enter email and password.',
        passwordTooShort: 'Password must be at least 6 characters.',
        emailTaken: 'This email is already registered.',
        checkEmail: 'Account created. Check your email to confirm it, then sign in.',
        emailNotConfirmed: 'Please confirm your email before signing in.',
        invalidLogin: 'Email or password is incorrect.',
        signupDisabled: 'Sign up is disabled in Supabase Auth settings.',
        emailRateLimit: 'Supabase email rate limit was reached. Please wait a bit, then try again.',
        emailSendError: 'Supabase could not send the confirmation email. Check Auth email/SMTP settings.',
        authError: 'Authentication failed. Please try again.',
        authUnavailable: 'Cloud login is unavailable. Please check your connection or continue without an account.',
        syncing: 'Syncing...', synced: 'Synced', syncError: 'Sync failed',
        logoutQuestion: 'Log out?', logoutWarning: 'Are you sure you want to log out? Any unsynced changes may be lost.', logoutConfirm: 'Log out'
      },
      vi: {
        allSets: 'Tất cả bộ từ', mySets: 'Bộ từ của tôi', importSet: 'Nhập bộ từ', exportAll: 'Xuất tất cả', importAll: 'Nhập tất cả', newSet: '+ Bộ từ mới', newSetPlus: '+ Bộ từ mới',
        folder: 'Thư mục', folders: 'thư mục', foldersHeading: 'Thư mục', wordSetsHeading: 'Bộ từ', newFolder: '+ Thư mục', newFolderPlus: '+ Thư mục', folderName: 'Tên thư mục', folderNamePlaceholder: 'VD: Tiếng Nhật N5',
        createFolder: 'Tạo thư mục', noFolder: 'Không nằm trong thư mục', setsInFolder: 'bộ từ', openFolder: 'Mở thư mục',
        quizAction: 'Luyện tập', createFolderMenu: 'Tạo thư mục', createFolderMenuSub: 'Gom các bộ từ liên quan lại với nhau.', createSetMenu: 'Tạo bộ từ',
        createSetMenuSub: 'Tạo một bộ từ vựng mới.', quizMenu: 'Luyện tập', quizMenuSub: 'Chọn bộ từ và bắt đầu ôn.', addExistingSets: 'Thêm bộ từ đã có',
        addSetsToFolder: 'Thêm bộ từ vào thư mục', addSelected: 'Thêm đã chọn', noSetsAvailable: 'Không có bộ từ nào để thêm.', chooseSet: 'Chọn bộ từ', noQuizSets: 'Chưa có bộ từ nào có ít nhất 2 từ.',
        backAllSets: '← Tất cả bộ từ', termsTab: '📚 Từ vựng', quizTab: '🎯 Luyện tập', rename: '✏ Đổi tên', bulkImport: '⬆ Nhập hàng loạt', bulkImportPlain: 'Nhập hàng loạt',
        importFile: 'Nhập file', export: 'Xuất', addTerm: '+ Thêm từ', addTermPlus: '+ Thêm từ', quizSettings: 'Cài đặt luyện tập', hideSettings: 'Ẩn cài đặt', showSettings: 'Hiện cài đặt',
        prompt: 'Câu hỏi', termToDef: 'Từ → Nghĩa', defToTerm: 'Nghĩa → Từ', mode: 'Chế độ', multipleChoice: 'Trắc nghiệm', writeAnswer: 'Tự nhập đáp án', flashcardMode: 'Flashcard', mixedMode: 'Hỗn hợp', randomPrompt: 'Ngẫu nhiên',
        choices: 'Lựa chọn', twoChoices: '2 lựa chọn', threeChoices: '3 lựa chọn', fourChoices: '4 lựa chọn', sixChoices: '6 lựa chọn', next: 'Tiếp theo', autoNext: 'Tự chuyển câu', manualNext: 'Chuyển thủ công', order: 'Thứ tự',
        shuffle: 'Trộn câu', setOrder: 'Theo bộ từ', shuffleAnswers: 'Trộn đáp án', on: 'Bật', off: 'Tắt', answers: 'Đáp án', belowQuestion: 'Dưới câu hỏi', aboveQuestion: 'Trên câu hỏi', bottomPosition: 'Dưới', inlinePosition: 'Trong thẻ', afterSubmitPosition: 'Sau khi trả lời', voice: 'Giọng đọc',
        manualPlay: 'Bấm để nghe', autoPlayPrompt: 'Tự đọc câu hỏi', revealAnswer: 'Hiện đáp án', startQuiz: 'Bắt đầu', startQuizArrow: 'Bắt đầu →', readyQuiz: 'Sẵn sàng luyện tập?',
        readyQuizSub: 'Thêm ít nhất 2 từ, rồi bấm Bắt đầu.', setName: 'Tên bộ từ', setNamePlaceholder: 'VD: Động từ tiếng Tây Ban Nha', termVoice: 'Giọng đọc từ',
        definitionVoice: 'Giọng đọc nghĩa', color: 'Màu', createSet: 'Tạo bộ từ', renameSet: 'Đổi tên bộ từ', save: 'Lưu', cancel: 'Hủy', addVocabulary: 'Thêm từ vựng',
        singleTerm: 'Một từ', translateFrom: 'Dịch từ', translateTo: 'Dịch sang', autoTranslate: 'Tự dịch', fillDefinition: 'Tự điền nghĩa từ mục từ',
        termPlaceholder: 'Từ cần học (VD: ephemeral)', definition: 'Nghĩa', translate: 'Dịch', pasteHint: 'Dán từ Word, Excel, Google Docs, v.v.',
        importPlaceholder: 'Từ 1\tNghĩa 1\nTừ 2\tNghĩa 2', betweenTermDef: 'Giữa từ và nghĩa', tab: 'Tab', comma: 'Dấu phẩy', custom: 'Tùy chỉnh:',
        betweenCards: 'Giữa các thẻ', newLine: 'Dòng mới', semicolon: 'Dấu chấm phẩy', preview: 'Xem trước', cards: 'thẻ', nothingPreview: 'Chưa có gì để xem trước.',
        deleteSetQuestion: 'Xóa bộ từ?', deleteSetWarningBefore: 'Thao tác này sẽ xóa vĩnh viễn', deleteSetWarningAfter: 'và toàn bộ từ bên trong.', deleteSet: 'Xóa bộ từ',
        noSets: 'Chưa có bộ từ', createFirstSet: 'Tạo bộ từ đầu tiên để bắt đầu học.', term: 'từ', terms: 'từ', noTerms: 'Chưa có từ nào',
        addTermsHint: 'Thêm từ thủ công hoặc nhập danh sách.', autoDetect: 'Tự nhận diện', japanese: 'Tiếng Nhật', vietnamese: 'Tiếng Việt', english: 'Tiếng Anh',
        korean: 'Tiếng Hàn', chinese: 'Tiếng Trung', chineseSimplified: 'Tiếng Trung (giản thể)', french: 'Tiếng Pháp', german: 'Tiếng Đức', spanish: 'Tiếng Tây Ban Nha', japaneseRomaji: 'Romaji tiếng Nhật',
        translating: 'Đang dịch...', translated: 'Đã dịch', translationUnavailable: 'Không thể dịch lúc này', bothTermDef: 'Vui lòng nhập cả từ và nghĩa.',
        nothingImport: 'Không có gì để nhập. Hãy kiểm tra dấu phân tách.', more: 'mục nữa', invalidSet: 'Dữ liệu bộ từ không hợp lệ', noTermsFound: 'Không tìm thấy từ nào',
        importedSet: 'Bộ từ đã nhập', importFileError: 'Không thể nhập file này. Hãy chọn file JSON bộ từ đã xuất hợp lệ.',
        noSetsExport: 'Chưa có bộ từ nào để xuất.', invalidLibrary: 'File thư viện không hợp lệ', noSetsFound: 'Không tìm thấy bộ từ nào',
        allSetsImportError: 'Không thể nhập file này. Hãy chọn file JSON thư viện WordSpark hợp lệ.', imported: 'Đã nhập', into: 'vào',
        continueQuizQuestion: 'Tiếp tục bài luyện?', continueQuizSub: 'Tiếp tục từ chỗ bạn dừng, hoặc bắt đầu bài mới.', chooseSettings: 'Chọn cài đặt, rồi bắt đầu bài luyện mới.',
        continueQuiz: 'Tiếp tục', startFresh: 'Làm lại từ đầu', noSavedQuiz: 'Không có bài luyện đã lưu.', savedSetMissing: 'Bộ từ của bài luyện đã lưu không còn tồn tại.',
        savedQuizRestoreError: 'Không thể khôi phục bài luyện đã lưu. Sẽ bắt đầu lại.', openSetFirst: 'Hãy mở một bộ từ trước khi luyện tập.',
        addTwoTerms: 'Thêm ít nhất 2 từ để bắt đầu luyện tập!', unknownError: 'Lỗi không xác định', couldNotStart: 'Không thể bắt đầu bài luyện', backSetup: 'Quay lại cài đặt',
        noWrongAnswers: 'Không có câu sai để ôn lại.', voiceUnsupported: 'Trình duyệt này không hỗ trợ đọc giọng nói.', termVoiceLive: 'Giọng đọc từ',
        definitionVoiceLive: 'Giọng đọc nghĩa', autoplay: 'Tự đọc', manual: 'Thủ công', promptOnly: 'Câu hỏi', below: 'Dưới', above: 'Trên', auto: 'Tự động',
        backToSetup: 'Quay lại cài đặt', whatDefinition: 'Nghĩa của từ này là gì…', whichTerm: 'Từ nào khớp với nghĩa này…', typeAnswer: 'Nhập đáp án', submit: 'Gửi',
        yourAnswer: 'Đáp án của bạn:', correctAnswer: 'Đáp án đúng:', correct: 'Chính xác!', incorrectHighlighted: 'Chưa đúng - đáp án đúng đã được đánh dấu ở trên.',
        previousQ: 'Câu trước (Q)', nextArrow: 'Câu tiếp (E)', restartR: 'Làm lại (R)', movingNext: 'Chính xác! Đang chuyển sang câu tiếp...',
        incorrectCorrect: 'Chưa đúng - đáp án đúng:', appearAgain: 'Câu này sẽ xuất hiện lại sau 5 câu.', score: 'Điểm của bạn',
        correctLabel: 'Đúng', wrongLabel: 'Sai', totalLabel: 'Tổng', tryAgain: 'Làm lại', quizWrong: 'Ôn câu sai', backTerms: 'Quay lại từ vựng',
        reviewIncorrect: 'Ôn các câu trả lời sai', noAnswer: 'Chưa trả lời', play: 'Nghe',
        searchPlaceholder: 'Tìm thư mục và bộ từ...', sortNewest: 'Mới nhất', sortOldest: 'Cũ nhất', sortAZ: 'A → Z', sortZA: 'Z → A', sortMost: 'Nhiều từ nhất',
        renameFolder: 'Đổi tên thư mục', deleteFolder: 'Xóa thư mục', deleteFolderQuestion: 'Xóa thư mục?',
        deleteFolderWarning: 'Thao tác này sẽ xóa vĩnh viễn thư mục', deleteFolderSetsNote: 'Các bộ từ bên trong sẽ được chuyển ra ngoài, không bị xóa.',
        noFolders: 'Chưa có thư mục', dragSetHint: 'Kéo thả bộ từ vào thư mục để sắp xếp',
        searchSetsPlaceholder: 'Tìm bộ từ...',
        settingsTitle: 'C\u00e0i \u0111\u1eb7t',
        languageSetting: 'Ng\u00f4n ng\u1eef',
        themeSetting: 'Giao di\u1ec7n',
        darkTheme: 'T\u1ed1i',
        lightTheme: 'S\u00e1ng',
        quizDefaults: 'M\u1eb7c \u0111\u1ecbnh quiz',
        voiceDefaults: 'M\u1eb7c \u0111\u1ecbnh gi\u1ecdng \u0111\u1ecdc',
        dataSetting: 'D\u1eef li\u1ec7u',
        aboutSetting: 'Gi\u1edbi thi\u1ec7u',
        ownerSetting: 'Ch\u1ee7 s\u1edf h\u1eefu',
        versionSetting: 'Phi\u00ean b\u1ea3n',
        ownershipKicker: '\u0110\u1ed9c quy\u1ec1n',
        ownershipLead: 'Ph\u1ea7n m\u1ec1m n\u00e0y thu\u1ed9c quy\u1ec1n s\u1edf h\u1eefu c\u1ee7a ',
        ownershipAlias: ', alias ',
        ownershipRights: 'T\u1ea5t c\u1ea3 quy\u1ec1n \u0111\u01b0\u1ee3c b\u1ea3o l\u01b0u.',
        login: '\u0110\u0103ng nh\u1eadp', logout: '\u0110\u0103ng xu\u1ea5t', signIn: '\u0110\u0103ng nh\u1eadp', signUp: '\u0110\u0103ng k\u00fd',
        welcomeBack: 'Ch\u00e0o m\u1eebng tr\u1edf l\u1ea1i', createAccount: 'T\u1ea1o t\u00e0i kho\u1ea3n',
        noAccount: 'Ch\u01b0a c\u00f3 t\u00e0i kho\u1ea3n?', haveAccount: '\u0110\u00e3 c\u00f3 t\u00e0i kho\u1ea3n?',
        authSubtitleLogin: 'Nh\u1eadp th\u00f4ng tin \u0111\u0103ng nh\u1eadp \u0111\u1ec3 truy c\u1eadp t\u00e0i kho\u1ea3n',
        authSubtitleRegister: 'T\u1ea1o t\u00e0i kho\u1ea3n \u0111\u1ec3 l\u01b0u ti\u1ebfn tr\u00ecnh h\u1ecdc',
        signInGoogle: 'Google',
        password: 'M\u1eadt kh\u1ea9u', passwordMin: 'M\u1eadt kh\u1ea9u (t\u1ed1i thi\u1ec3u 6 k\u00fd t\u1ef1)',
        fillEmailPassword: 'Vui l\u00f2ng nh\u1eadp email v\u00e0 m\u1eadt kh\u1ea9u.',
        passwordTooShort: 'M\u1eadt kh\u1ea9u ph\u1ea3i c\u00f3 \u00edt nh\u1ea5t 6 k\u00fd t\u1ef1.',
        emailTaken: 'Email n\u00e0y \u0111\u00e3 \u0111\u01b0\u1ee3c \u0111\u0103ng k\u00fd.',
        checkEmail: 'T\u00e0i kho\u1ea3n \u0111\u00e3 \u0111\u01b0\u1ee3c t\u1ea1o. H\u00e3y ki\u1ec3m tra email \u0111\u1ec3 x\u00e1c nh\u1eadn, r\u1ed3i \u0111\u0103ng nh\u1eadp.',
        emailNotConfirmed: 'H\u00e3y x\u00e1c nh\u1eadn email tr\u01b0\u1edbc khi \u0111\u0103ng nh\u1eadp.',
        invalidLogin: 'Email ho\u1eb7c m\u1eadt kh\u1ea9u kh\u00f4ng \u0111\u00fang.',
        signupDisabled: 'Supabase Auth \u0111ang t\u1eaft \u0111\u0103ng k\u00fd t\u00e0i kho\u1ea3n.',
        emailRateLimit: 'Supabase \u0111\u00e3 ch\u1ea1m gi\u1edbi h\u1ea1n g\u1eedi email. H\u00e3y ch\u1edd m\u1ed9t l\u00fac r\u1ed3i th\u1eed l\u1ea1i.',
        emailSendError: 'Supabase kh\u00f4ng g\u1eedi \u0111\u01b0\u1ee3c email x\u00e1c nh\u1eadn. H\u00e3y ki\u1ec3m tra c\u00e0i \u0111\u1eb7t Email/SMTP trong Auth.',
        authError: 'X\u00e1c th\u1ef1c th\u1ea5t b\u1ea1i. Vui l\u00f2ng th\u1eed l\u1ea1i.',
        authUnavailable: 'Ch\u01b0a th\u1ec3 m\u1edf \u0111\u0103ng nh\u1eadp \u0111\u00e1m m\u00e2y. H\u00e3y ki\u1ec3m tra k\u1ebft n\u1ed1i ho\u1eb7c ti\u1ebfp t\u1ee5c kh\u00f4ng c\u1ea7n t\u00e0i kho\u1ea3n.',
        syncing: '\u0110ang \u0111\u1ed3ng b\u1ed9...', synced: '\u0110\u00e3 \u0111\u1ed3ng b\u1ed9', syncError: '\u0110\u1ed3ng b\u1ed9 th\u1ea5t b\u1ea1i',
        logoutQuestion: '\u0110\u0103ng xu\u1ea5t?', logoutWarning: 'B\u1ea1n c\u00f3 ch\u1eafc mu\u1ed1n \u0111\u0103ng xu\u1ea5t? C\u00e1c thay \u0111\u1ed5i ch\u01b0a \u0111\u1ed3ng b\u1ed9 c\u00f3 th\u1ec3 b\u1ecb m\u1ea5t.', logoutConfirm: '\u0110\u0103ng xu\u1ea5t'
      }
    };

    const QUIZ_SAVE_KEY = 'vv3-active-quiz';
    const SETTINGS_KEY = 'wordspark-settings';
    const LEGACY_DATA_KEY = 'vv3';
    const GUEST_DATA_KEY = 'vv3:guest';
    const DEFAULT_SETTINGS = {
      theme: 'dark',
      termLang: 'ja',
      defLang: 'vi',
      quizDirection: 'term2def',
      quizMode: 'choice',
      quizChoices: '4',
      quizAutoNext: 'on',
      quizShuffle: 'on',
      quizShuffleAnswers: 'on',
      quizAnswerPosition: 'bottom',
      quizAutoVoice: 'off'
    };
    let appSettings = (() => {
      try {
        return { ...DEFAULT_SETTINGS, ...(JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null') || {}) };
      } catch {
        return { ...DEFAULT_SETTINGS };
      }
    })();
    function normalizeDb(saved) {
      saved = saved || { sets: [], folders: [] };
      const safeSets = Array.isArray(saved.sets) ? saved.sets.map((set, index) => ({
        id: set?.id || `set-${Date.now().toString(36)}-${index}`,
        name: String(set?.name || `${UI_TEXT.en.importedSet} ${index + 1}`),
        color: COLORS[set?.color] ? set.color : 'purple',
        folderId: set?.folderId || null,
        termLang: LANGS[set?.termLang] ? set.termLang : 'ja',
        defLang: LANGS[set?.defLang] ? set.defLang : 'vi',
        terms: Array.isArray(set?.terms) ? set.terms.map(term => ({
          id: term?.id || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
          term: String(term?.term || ''),
          def: String(term?.def || term?.definition || '')
        })).filter(term => term.term || term.def) : []
      })) : [];
      const safeFolders = Array.isArray(saved.folders) ? saved.folders.map((folder, index) => ({
        id: folder?.id || `folder-${Date.now().toString(36)}-${index}`,
        name: String(folder?.name || `${UI_TEXT.en.folder} ${index + 1}`)
      })).filter(folder => folder.name.trim()) : [];
      return { ...saved, sets: safeSets, folders: safeFolders };
    }
    function dataStorageKey() {
      return currentUser?.id ? `vv3:user:${currentUser.id}` : GUEST_DATA_KEY;
    }
    function loadStoredDb() {
      try {
        const key = dataStorageKey();
        const raw = localStorage.getItem(key) || (!currentUser ? localStorage.getItem(LEGACY_DATA_KEY) : null);
        return normalizeDb(JSON.parse(raw || 'null') || { sets: [], folders: [] });
      } catch {
        return { sets: [], folders: [] };
      }
    }
    let db = loadStoredDb();
    if (!Array.isArray(db.folders)) db.folders = [];
    db.sets.forEach(s => { if (!('folderId' in s)) s.folderId = null; });
    let activeId = null, currentFolderId = null, quizState = null, quizTimer = null, pendingColor = 'purple', renameId = null, deleteId = null;
    let renameFolderId = null, deleteFolderId = null, dragSetId = null;
    let translateTimer = null, voiceTimer = null, audioCtx = null, lastAutoDef = '';

    function useStoredDbForCurrentUser() {
      db = loadStoredDb();
      if (!Array.isArray(db.folders)) db.folders = [];
      db.sets.forEach(s => {
        if (!('folderId' in s)) s.folderId = null;
        if (!Array.isArray(s.terms)) s.terms = [];
      });
    }
    const save = () => { localStorage.setItem(dataStorageKey(), JSON.stringify(db)); debouncedSync(); };
    const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    const shuffle = a => [...a].sort(() => Math.random() - 0.5);
    const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const getSet = id => db.sets.find(s => s.id === id);
    const cur = () => getSet(activeId);
    const getFolder = id => db.folders.find(f => f.id === id);
    let uiLang = localStorage.getItem(UI_LANG_KEY) || 'en';
    if (!UI_TEXT[uiLang]) uiLang = 'en';
    const t = key => UI_TEXT[uiLang]?.[key] || UI_TEXT.en[key] || key;
    function langName(value) {
      const keys = { auto: 'autoDetect', ja: 'japanese', vi: 'vietnamese', en: 'english', ko: 'korean', 'zh-CN': 'chinese', fr: 'french', de: 'german', es: 'spanish' };
      return t(keys[value] || value);
    }
    function setSelectValue(id, value) {
      const el = document.getElementById(id);
      if (el) el.value = value;
    }
    function saveAppSettings() {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(appSettings));
    }
    function applyTheme() {
      document.body.classList.toggle('theme-light', appSettings.theme === 'light');
    }
    function applyQuizDefaults() {
      if (quizState) return;
      setSelectValue('quiz-direction', appSettings.quizDirection);
      setSelectValue('quiz-mode', appSettings.quizMode);
      setSelectValue('quiz-choices', appSettings.quizChoices);
      setSelectValue('quiz-auto-next', appSettings.quizAutoNext);
      setSelectValue('quiz-shuffle', appSettings.quizShuffle);
      setSelectValue('quiz-shuffle-answers', appSettings.quizShuffleAnswers);
      setSelectValue('quiz-answer-position', appSettings.quizAnswerPosition);
      setSelectValue('quiz-auto-voice', appSettings.quizAutoVoice);
      updateQuizModeControls();
    }
    function syncSettingsControls() {
      setSelectValue('settings-theme', appSettings.theme);
      setSelectValue('settings-quiz-direction', appSettings.quizDirection);
      setSelectValue('settings-quiz-mode', appSettings.quizMode);
      setSelectValue('settings-quiz-choices', appSettings.quizChoices);
      setSelectValue('settings-quiz-auto-next', appSettings.quizAutoNext);
      setSelectValue('settings-quiz-shuffle', appSettings.quizShuffle);
      setSelectValue('settings-quiz-shuffle-answers', appSettings.quizShuffleAnswers);
      setSelectValue('settings-quiz-answer-position', appSettings.quizAnswerPosition);
      setSelectValue('settings-quiz-auto-voice', appSettings.quizAutoVoice);
      setSelectValue('settings-term-lang', appSettings.termLang);
      setSelectValue('settings-def-lang', appSettings.defLang);
    }
    function updateQuizModeControls() {
      const quizMode = document.getElementById('quiz-mode')?.value || appSettings.quizMode;
      const settingsMode = document.getElementById('settings-quiz-mode')?.value || appSettings.quizMode;
      const quizNeedsChoices = quizMode === 'choice' || quizMode === 'mixed';
      const settingsNeedsChoices = settingsMode === 'choice' || settingsMode === 'mixed';
      document.getElementById('quiz-choices-field')?.classList.toggle('is-hidden', !quizNeedsChoices);
      document.getElementById('settings-quiz-choices-field')?.classList.toggle('is-hidden', !settingsNeedsChoices);
      document.getElementById('quiz-shuffle-answers-field')?.classList.toggle('is-hidden', !quizNeedsChoices);
      document.getElementById('settings-quiz-shuffle-answers-field')?.classList.toggle('is-hidden', !settingsNeedsChoices);
    }
    function applyAppSettings() {
      applyTheme();
      syncSettingsControls();
      applyQuizDefaults();
      updateQuizModeControls();
    }
    function updateAppSetting(key, value) {
      if (!(key in DEFAULT_SETTINGS)) return;
      appSettings[key] = value;
      saveAppSettings();
      applyAppSettings();
      if (key === 'termLang') setSelectValue('set-term-lang', value);
      if (key === 'defLang') setSelectValue('set-def-lang', value);
    }
    function runSettingsDataAction(action) {
      closeSettingsMenu();
      if (action === 'importSet') return openSetImport();
      if (action === 'exportAll') return exportAllSets();
      if (action === 'importAll') return openAllSetsImport();
    }
    function applyUiLanguage() {
      document.documentElement.lang = uiLang;
      document.getElementById('ui-language').value = uiLang;
      document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
      document.querySelectorAll('[data-i18n-placeholder]').forEach(el => { el.placeholder = t(el.dataset.i18nPlaceholder); });
      document.querySelectorAll('option').forEach(option => {
        if (option.dataset.i18n) return;
        if (option.value === 'ja-Latn') option.textContent = t('japaneseRomaji');
        else if (LANGS[option.value]) option.textContent = langName(option.value);
      });
      syncSettingsControls();
      renderFolderOptions(document.getElementById('set-folder')?.value || currentFolderId);
      if (!activeId) document.getElementById('header-badge').textContent = t('allSets');
      setQuizSettingsOpen(!document.getElementById('quiz-controls').classList.contains('collapsed'));
      applyQuizDefaults();
      updateQuizModeControls();
      renderGrid();
      if (activeId) { renderLib(); if (!quizState) renderQuizSetupPrompt(); }
      updatePreview();
    }
    function toggleSettingsMenu(event) {
      event?.stopPropagation();
      document.getElementById('settings-menu')?.classList.toggle('open');
    }
    function closeSettingsMenu() {
      document.getElementById('settings-menu')?.classList.remove('open');
    }
    document.addEventListener('click', e => {
      const menu = document.getElementById('settings-menu');
      if (menu && !menu.contains(e.target)) closeSettingsMenu();
    });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') closeSettingsMenu();
    });
    function setUiLanguage(value) {
      uiLang = UI_TEXT[value] ? value : 'en';
      localStorage.setItem(UI_LANG_KEY, uiLang);
      applyUiLanguage();
      if (quizState) renderQuiz();
    }

    // PAGES
    function showPage(n) { document.querySelectorAll('.page').forEach(p => p.classList.remove('visible')); document.getElementById('page-' + n).classList.add('visible'); }
    function goHome() {
      document.body.classList.remove('quiz-focus');
      document.getElementById('page-set').classList.remove('quiz-active');
      document.getElementById('tc-quiz').classList.remove('quiz-running');
      document.getElementById('quiz-area').classList.remove('quiz-live');
      currentFolderId = null;
      activeId = null; document.getElementById('header-badge').textContent = t('allSets'); showPage('home'); renderGrid();
      window.history.replaceState(null, null, ' ');
    }
    function openFolder(id) {
      currentFolderId = id || null;
      activeId = null;
      document.getElementById('header-badge').textContent = currentFolderId ? getFolder(currentFolderId)?.name || t('folder') : t('allSets');
      showPage('home');
      renderGrid();
      if (id) window.history.replaceState(null, null, '#folder-' + id);
      else window.history.replaceState(null, null, ' ');
    }
    function openSet(id) {
      activeId = id; const s = cur();
      document.getElementById('header-badge').textContent = s.name;
      document.getElementById('bc-name').textContent = s.name;
      showPage('set'); showTab('library'); renderLib(); renderQuizSetupPrompt();
      window.history.replaceState(null, null, '#set-' + id);
    }
    function quizLaunchSets() {
      const scoped = db.sets.filter(s => !currentFolderId || s.folderId === currentFolderId);
      return scoped.filter(s => s.terms.length >= 2);
    }
    function openQuizLauncher() {
      document.getElementById('quiz-launch-search').value = '';
      filterQuizLaunchSets();
      document.getElementById('modal-quiz-launcher').classList.add('open');
      setTimeout(() => document.getElementById('quiz-launch-search').focus(), 80);
    }
    function filterQuizLaunchSets() {
      const select = document.getElementById('quiz-launch-set');
      const query = (document.getElementById('quiz-launch-search')?.value || '').trim().toLowerCase();
      let sets = quizLaunchSets();
      if (query) {
        sets = sets.filter(s => s.name.toLowerCase().includes(query) || s.terms.some(v => v.term.toLowerCase().includes(query) || v.def.toLowerCase().includes(query)));
      }
      if (!sets.length) {
        select.innerHTML = `<option value="">${query ? t('noSetsFound') : t('noQuizSets')}</option>`;
      } else {
        const prev = select.value;
        select.innerHTML = sets.map(s => `<option value="${s.id}">${esc(s.name)} (${s.terms.length} ${s.terms.length === 1 ? t('term') : t('terms')})</option>`).join('');
        if (prev && sets.find(s => s.id === prev)) select.value = prev;
      }
    }
    function launchQuizFromHome() {
      const id = document.getElementById('quiz-launch-set').value;
      if (!id) return alert(t('noQuizSets'));
      closeModal('quiz-launcher');
      openSet(id);
      showTab('quiz');
      setTimeout(startQuiz, 0);
    }

    // TABS
    function showTab(n) {
      if (n !== 'quiz') {
        document.body.classList.remove('quiz-focus');
        document.getElementById('page-set').classList.remove('quiz-active');
        if (activeId) window.history.replaceState(null, null, '#set-' + activeId);
      } else {
        if (activeId) window.history.replaceState(null, null, '#set-' + activeId + '-quiz');
      }
      ['library', 'quiz'].forEach(t => {
        document.getElementById('tc-' + t).style.display = t === n ? 'block' : 'none';
        document.getElementById('tab-' + t).classList.toggle('active', t === n);
      });
      if (n === 'quiz' && !quizState) renderQuizSetupPrompt();
    }

    // MODALS
    function closeModal(n) { document.getElementById('modal-' + n).classList.remove('open'); }
    document.querySelectorAll('.modal-backdrop').forEach(m => m.addEventListener('click', e => { if (e.target === m) m.classList.remove('open'); }));

    // SETS GRID
    function getSearchQuery() {
      return (document.getElementById('home-search')?.value || '').trim().toLowerCase();
    }
    function getSortMode() {
      return document.getElementById('home-sort')?.value || 'newest';
    }
    function sortItems(items, mode, isFolder) {
      const sorted = [...items];
      switch (mode) {
        case 'az': sorted.sort((a, b) => a.name.localeCompare(b.name)); break;
        case 'za': sorted.sort((a, b) => b.name.localeCompare(a.name)); break;
        case 'oldest': sorted.sort((a, b) => (a.id || '').localeCompare(b.id || '')); break;
        case 'most': if (!isFolder) sorted.sort((a, b) => (b.terms?.length || 0) - (a.terms?.length || 0)); break;
        default: sorted.sort((a, b) => (b.id || '').localeCompare(a.id || '')); break;
      }
      return sorted;
    }
    function renderGrid() {
      const g = document.getElementById('sets-grid');
      const trail = document.getElementById('folder-trail');
      const tools = document.getElementById('folder-tools');
      const currentFolder = currentFolderId ? getFolder(currentFolderId) : null;
      const query = getSearchQuery();
      const sortMode = getSortMode();
      trail.innerHTML = currentFolder
        ? `<button onclick="openFolder(null)">${t('allSets')}</button><span>/</span><span>${esc(currentFolder.name)}</span>`
        : '';
      tools.innerHTML = currentFolder
        ? `<button class="btn btn-ghost btn-sm" onclick="openAddSetsToFolder()">${t('addExistingSets')}</button>`
        : '';
      let visibleFolders = currentFolderId ? [] : db.folders;
      let visibleSets = currentFolderId ? db.sets.filter(s => s.folderId === currentFolderId) : [...db.sets];
      if (query) {
        visibleFolders = visibleFolders.filter(f => f.name.toLowerCase().includes(query));
        visibleSets = visibleSets.filter(s => String(s.name || '').toLowerCase().includes(query) || (Array.isArray(s.terms) ? s.terms : []).some(v => String(v.term || '').toLowerCase().includes(query) || String(v.def || '').toLowerCase().includes(query)));
      }
      visibleFolders = sortItems(visibleFolders, sortMode, true);
      visibleSets = sortItems(visibleSets, sortMode, false);
      if (query && !visibleFolders.length && !visibleSets.length) {
        g.innerHTML = `<div class="empty"><div class="empty-icon">📚</div><div class="empty-title">${query ? t('noSetsFound') : t('noSets')}</div><div class="empty-sub">${query ? '' : t('createFirstSet')}</div></div>`;
        return;
      }
      let html = '';
      if (!currentFolderId) {
        html += `<div class="sets-section">`;
        html += `<div class="sets-section-heading"><span class="section-icon">📁</span>${t('foldersHeading')}<span class="section-count">${visibleFolders.length}</span></div>`;
        html += `<div class="sets-section-grid">`;
        html += visibleFolders.map(f => {
          const n = db.sets.filter(s => s && s.folderId === f.id).length;
          return `<div class="set-card folder-card" data-folder-id="${f.id}" onclick="openFolder('${f.id}')" title="${t('openFolder')}" ondragover="event.preventDefault();this.classList.add('drag-over')" ondragleave="this.classList.remove('drag-over')" ondrop="dropSetOnFolder(event,'${f.id}')"><div class="set-card-actions" onclick="event.stopPropagation()"><button class="icon-btn" title="${t('renameFolder')}" onclick="openRenameFolderModal('${f.id}')">✏</button><button class="icon-btn" title="${t('deleteFolder')}" onclick="openDeleteFolderModal('${f.id}')">🗑</button></div><div class="set-card-color">📁</div><div class="set-card-name">${esc(f.name)}</div><div class="set-card-meta">${n} ${t('setsInFolder')}</div></div>`;
        }).join('');
        html += `<div class="set-card set-new" onclick="openFolderModal()"><div class="plus">+</div>${t('newFolder')}</div>`;
        html += `</div></div>`;
      }
      html += `<div class="sets-section">`;
      html += `<div class="sets-section-heading"><span class="section-icon">📘</span>${t('wordSetsHeading')}<span class="section-count">${visibleSets.length}</span></div>`;
      html += `<div class="sets-section-grid">`;
      html += visibleSets.map(s => {
        const c = COLORS[s.color] || COLORS.purple, n = (Array.isArray(s.terms) ? s.terms : []).length;
        return `<div class="set-card" draggable="true" data-set-id="${s.id}" onclick="openSet('${s.id}')" ondragstart="onDragStart(event,'${s.id}')" ondragend="onDragEnd(event)"><div class="set-card-actions" onclick="event.stopPropagation()"><button class="icon-btn" title="Share online" onclick="shareSetOnline('${s.id}')">🔗</button><button class="icon-btn" title="${t('rename')}" onclick="openRenameForId('${s.id}')">✏</button><button class="icon-btn" title="${t('deleteSet')}" onclick="openDeleteModal('${s.id}')">🗑</button></div><div class="set-card-color ${c.cls}">${c.emoji}</div><div class="set-card-name">${esc(s.name)}</div><div class="set-card-meta">${n} ${n === 1 ? t('term') : t('terms')}</div></div>`;
      }).join('');
      html += `<div class="set-card set-new" onclick="openNewSetModal()"><div class="plus">+</div>${t('newSet')}</div>`;
      html += `</div></div>`;
      g.innerHTML = html;
    }
    function onDragStart(e, setId) { dragSetId = setId; e.target.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; }
    function onDragEnd(e) { dragSetId = null; e.target.classList.remove('dragging'); document.querySelectorAll('.drag-over').forEach(el => el.classList.remove('drag-over')); }
    function dropSetOnFolder(e, folderId) { e.preventDefault(); e.currentTarget.classList.remove('drag-over'); if (!dragSetId) return; const s = getSet(dragSetId); if (s) { s.folderId = folderId; save(); renderGrid(); } dragSetId = null; }
    function openRenameFolderModal(id) { const f = getFolder(id); if (!f) return; renameFolderId = id; document.getElementById('rename-folder-input').value = f.name; document.getElementById('modal-rename-folder').classList.add('open'); setTimeout(() => document.getElementById('rename-folder-input').focus(), 80); }
    function saveRenameFolder() { const name = document.getElementById('rename-folder-input').value.trim(); if (!name || !renameFolderId) return; const f = getFolder(renameFolderId); if (f) { f.name = name; save(); } closeModal('rename-folder'); if (currentFolderId === renameFolderId) document.getElementById('header-badge').textContent = name; renderGrid(); }
    document.getElementById('rename-folder-input').addEventListener('keydown', e => { if (e.key === 'Enter') saveRenameFolder(); });
    function openDeleteFolderModal(id) { deleteFolderId = id; document.getElementById('del-folder-name').textContent = getFolder(id)?.name || ''; document.getElementById('modal-delete-folder').classList.add('open'); }
    function confirmDeleteFolder() {
      if (!deleteFolderId) return;
      const id = deleteFolderId;
      db.sets.forEach(s => { if (s.folderId === id) s.folderId = null; });
      db.folders = db.folders.filter(f => f.id !== id);
      deleteFolderId = null;
      save();
      closeModal('delete-folder');
      if (currentFolderId === id) currentFolderId = null;
      showPage('home');
      renderGrid();
    }

    // NEW SET MODAL
    function renderFolderOptions(selectedId) {
      const select = document.getElementById('set-folder');
      select.innerHTML = `<option value="">${t('noFolder')}</option>` + db.folders.map(f => `<option value="${f.id}">${esc(f.name)}</option>`).join('');
      select.value = selectedId || '';
    }
    function openFolderModal() {
      document.getElementById('folder-name-input').value = '';
      document.getElementById('modal-folder').classList.add('open');
      setTimeout(() => document.getElementById('folder-name-input').focus(), 80);
    }
    function saveFolder() {
      const name = document.getElementById('folder-name-input').value.trim();
      if (!name) return;
      const folder = { id: uid(), name };
      db.folders.push(folder);
      save();
      closeModal('folder');
      currentFolderId = null;
      showPage('home');
      renderGrid();
    }
    document.getElementById('folder-name-input').addEventListener('keydown', e => { if (e.key === 'Enter') saveFolder(); });
    function openAddSetsToFolder() {
      if (!currentFolderId) return;
      const list = document.getElementById('folder-set-list');
      const available = db.sets.filter(s => (s.folderId || null) !== currentFolderId);
      if (!available.length) {
        list.innerHTML = `<div class="empty" style="padding:2rem 1rem"><div class="empty-title">${t('noSetsAvailable')}</div></div>`;
      } else {
        list.innerHTML = available.map(s => `<label class="word-card" style="cursor:pointer">
      <input type="checkbox" class="folder-set-check" value="${s.id}" style="accent-color:var(--accent)">
      <div class="word-term" style="min-width:0">${esc(s.name)}</div>
      <div class="word-def">${s.terms.length} ${s.terms.length === 1 ? t('term') : t('terms')}</div>
    </label>`).join('');
      }
      document.getElementById('modal-folder-sets').classList.add('open');
    }
    function saveSetsToFolder() {
      if (!currentFolderId) return;
      document.querySelectorAll('.folder-set-check:checked').forEach(input => {
        const s = getSet(input.value);
        if (s) s.folderId = currentFolderId;
      });
      save();
      closeModal('folder-sets');
      renderGrid();
    }
    function openNewSetModal() {
      renameId = null; pendingColor = 'purple';
      document.getElementById('modal-set-title').textContent = t('newSet');
      document.getElementById('modal-set-btn').textContent = t('createSet');
      document.getElementById('set-name-input').value = '';
      renderFolderOptions(currentFolderId);
      document.getElementById('set-term-lang').value = appSettings.termLang || 'ja';
      document.getElementById('set-def-lang').value = appSettings.defLang || 'vi';
      document.querySelectorAll('.color-swatch').forEach(el => el.classList.toggle('selected', el.dataset.color === 'purple'));
      document.getElementById('modal-set').classList.add('open');
      setTimeout(() => document.getElementById('set-name-input').focus(), 80);
    }
    function openRenameModal() { openRenameForId(activeId); }
    function openRenameForId(id) {
      const s = getSet(id); if (!s) return;
      renameId = id; pendingColor = s.color || 'purple';
      document.getElementById('modal-set-title').textContent = t('renameSet');
      document.getElementById('modal-set-btn').textContent = t('save');
      document.getElementById('set-name-input').value = s.name;
      renderFolderOptions(s.folderId || null);
      document.getElementById('set-term-lang').value = s.termLang || 'ja';
      document.getElementById('set-def-lang').value = s.defLang || 'vi';
      document.querySelectorAll('.color-swatch').forEach(el => el.classList.toggle('selected', el.dataset.color === pendingColor));
      document.getElementById('modal-set').classList.add('open');
      setTimeout(() => document.getElementById('set-name-input').focus(), 80);
    }
    function pickColor(c) { pendingColor = c; document.querySelectorAll('.color-swatch').forEach(el => el.classList.toggle('selected', el.dataset.color === c)); }
    function saveSet() {
      const name = document.getElementById('set-name-input').value.trim(); if (!name) return;
      const folderId = document.getElementById('set-folder').value || null;
      const termLang = document.getElementById('set-term-lang').value || 'auto';
      const defLang = document.getElementById('set-def-lang').value || 'auto';
      if (renameId) {
        const s = getSet(renameId); s.name = name; s.color = pendingColor; s.folderId = folderId; s.termLang = termLang; s.defLang = defLang; save(); closeModal('set');
        if (activeId === renameId) { document.getElementById('header-badge').textContent = name; document.getElementById('bc-name').textContent = name; document.getElementById('lib-title').textContent = name; }
        else renderGrid();
      } else {
        const s = { id: uid(), name, color: pendingColor, folderId, termLang, defLang, terms: [] };
        db.sets.push(s);
        save();
        closeModal('set');
        currentFolderId = folderId || null;
        showPage('home');
        renderGrid();
      }
    }
    document.getElementById('set-name-input').addEventListener('keydown', e => { if (e.key === 'Enter') saveSet(); });
    // DELETE
    function openDeleteModal(id) { deleteId = id; document.getElementById('del-set-name').textContent = getSet(id)?.name || ''; document.getElementById('modal-delete').classList.add('open'); }
    function confirmDelete() {
      if (!deleteId) return;
      const id = deleteId;
      db.sets = db.sets.filter(s => s.id !== id);
      deleteId = null;
      save();
      closeModal('delete');
      if (activeId === id) goHome();
      else {
        showPage('home');
        renderGrid();
      }
    }

    // ADD TERM MODAL
    function openAddModal(tab) { document.getElementById('modal-add').classList.add('open'); switchMTab(tab || 'single'); }
    function switchMTab(n) {
      document.querySelectorAll('#modal-add .mtab').forEach((t, i) => t.classList.toggle('active', (i === 0 && n === 'single') || (i === 1 && n === 'import')));
      document.querySelectorAll('#modal-add .mtab-panel').forEach((p, i) => p.classList.toggle('active', (i === 0 && n === 'single') || (i === 1 && n === 'import')));
    }

    // LIBRARY
    let editingTermIndex = null;
    window.startEditTerm = function(i) {
      editingTermIndex = i;
      renderLib();
      setTimeout(() => document.getElementById('edit-term-' + i)?.focus(), 50);
    };
    window.cancelEditTerm = function() {
      editingTermIndex = null;
      renderLib();
    };
    window.saveEditTerm = function(i) {
      const s = cur(); if (!s) return;
      const termInput = document.getElementById('edit-term-' + i);
      const defInput = document.getElementById('edit-def-' + i);
      if (!termInput || !defInput) return;
      const term = termInput.value.trim();
      const def = defInput.value.trim();
      if (!term || !def) return alert(t('fillBothTermDef') || 'Please fill out both term and definition.');
      s.terms[i].term = term;
      s.terms[i].def = def;
      save();
      editingTermIndex = null;
      renderLib();
    };

    function renderLib() {
      const s = cur(); if (!s) return;
      document.getElementById('lib-title').textContent = s.name;
      document.getElementById('lib-meta').textContent = s.terms.length + ' ' + (s.terms.length === 1 ? t('term') : t('terms'));
      const l = document.getElementById('cards-list');
      if (!s.terms.length) { l.innerHTML = `<div class="empty"><div class="empty-icon">📖</div><div class="empty-title">${t('noTerms')}</div><div class="empty-sub">${t('addTermsHint')}</div></div>`; return; }
      l.innerHTML = s.terms.map((v, i) => {
        if (i === editingTermIndex) {
          const escTerm = esc(v.term).replace(/"/g, '&quot;');
          const escDef = esc(v.def).replace(/"/g, '&quot;');
          return `<div class="word-card">
            <input class="form-input" id="edit-term-${i}" value="${escTerm}" style="flex:1" onkeydown="if(event.key==='Enter') saveEditTerm(${i})">
            <div class="word-divider"></div>
            <input class="form-input" id="edit-def-${i}" value="${escDef}" style="flex:2" onkeydown="if(event.key==='Enter') saveEditTerm(${i})">
            <div class="word-actions" style="display:flex;gap:4px">
              <button class="btn btn-primary btn-sm" onclick="saveEditTerm(${i})" title="Save" style="padding:4px 8px;font-size:12px;height:auto;min-width:auto">Save</button>
              <button class="btn btn-ghost btn-sm" onclick="cancelEditTerm()" title="Cancel" style="padding:4px 8px;font-size:12px;height:auto;min-width:auto">Cancel</button>
            </div>
          </div>`;
        }
        return `<div class="word-card"><div class="word-term">${esc(v.term)}</div><div class="word-divider"></div><div class="word-def">${esc(v.def)}</div><div class="word-actions"><button class="icon-btn" onclick="startEditTerm(${i})" title="Edit">✏️</button><button class="icon-btn" onclick="deleteTerm(${i})" title="Delete">🗑</button></div></div>`;
      }).join('');
    }
    function downloadJson(payload, filename) {
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 0);
      a.remove();
    }
    function pickJsonFile(onPick) {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'application/json,.json';
      input.style.display = 'none';
      input.addEventListener('change', e => {
        const file = e.target.files?.[0];
        input.remove();
        if (file) onPick(file);
      }, { once: true });
      document.body.appendChild(input);
      input.click();
    }
    function readJsonFile(file, onSuccess, onError) {
      const reader = new FileReader();
      reader.onload = ev => {
        try {
          onSuccess(JSON.parse(ev.target.result));
        } catch (err) {
          onError?.(err);
        }
      };
      reader.onerror = () => onError?.(reader.error);
      reader.readAsText(file);
    }
    let pendingSharedSetImport = null;

    function showToast(message, type = 'success') {
      const container = document.getElementById('toast-container');
      if (!container) {
        console[type === 'error' ? 'error' : 'log'](message);
        return;
      }
      const toast = document.createElement('div');
      toast.className = `toast toast-${type}`;
      toast.textContent = message;
      container.appendChild(toast);
      requestAnimationFrame(() => toast.classList.add('show'));
      setTimeout(() => {
        toast.classList.remove('show');
        setTimeout(() => toast.remove(), 250);
      }, 3600);
    }

    function setShareBusy(isBusy) {
      document.querySelectorAll('[data-share-set]').forEach(btn => {
        btn.disabled = isBusy;
        btn.textContent = isBusy ? 'Sharing...' : 'Share Online';
      });
    }
    function shareUrlForId(id) {
      return `${window.location.origin}${window.location.pathname}#share-${id}`;
    }
    function setPayloadForSharing(set) {
      return {
        app: 'WordSpark',
        type: 'wordspark-set',
        exportedAt: new Date().toISOString(),
        set: {
          name: set.name,
          color: set.color || 'purple',
          termLang: set.termLang || 'auto',
          defLang: set.defLang || 'auto',
          terms: (Array.isArray(set.terms) ? set.terms : []).map(v => ({
            term: String(v.term || '').trim(),
            def: String(v.def || '').trim()
          })).filter(v => v.term && v.def)
        }
      };
    }
    async function postSharedSet(payload) {
      const session = (await supabaseClient.auth.getSession())?.data?.session || loadStoredAuthSession();
      if (!session?.access_token) throw new Error('Please log in before sharing a set online.');
      const res = await fetch(`${SUPABASE_URL}/rest/v1/shared_sets`, {
        method: 'POST',
        headers: {
          apikey: SUPABASE_KEY,
          Authorization: `Bearer ${session.access_token}`,
          'Content-Type': 'application/json',
          Prefer: 'return=representation'
        },
        body: JSON.stringify({
          owner_id: currentUser?.id || session.user?.id,
          title: payload.set.name,
          payload
        })
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.message || data?.error || 'Unable to share this set online.');
      return Array.isArray(data) ? data[0] : data;
    }
    async function shareSetOnline(id = activeId) {
      const s = getSet(id);
      if (!s) return;
      try {
        setShareBusy(true);
        const shared = await postSharedSet(setPayloadForSharing(s));
        const url = shareUrlForId(shared.id);
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(url);
          showToast('Share link copied to clipboard.');
        } else {
          showToast(`Share link ready: ${url}`);
        }
      } catch (err) {
        showToast(err?.message || 'Unable to share this set online.', 'error');
      } finally {
        setShareBusy(false);
      }
    }
    async function loadSharedSet(id) {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/shared_sets?id=eq.${encodeURIComponent(id)}&select=payload,title`, {
        headers: {
          apikey: SUPABASE_KEY,
          Authorization: `Bearer ${SUPABASE_KEY}`,
          Accept: 'application/vnd.pgrst.object+json'
        }
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.message || data?.error || 'Shared set not found.');
      return data;
    }
    async function importSharedSetFromUrl(id) {
      try {
        const shared = await loadSharedSet(id);
        const source = getSetSource(shared.payload);
        const imported = normalizeSet(source, shared.title || t('importedSet'));
        pendingSharedSetImport = imported;
        document.getElementById('shared-set-name').textContent = imported.name;
        document.getElementById('shared-set-meta').textContent = `${imported.terms.length} ${imported.terms.length === 1 ? t('term') : t('terms')}`;
        document.getElementById('modal-shared-set').classList.add('open');
      } catch (err) {
        showToast(err?.message || 'Unable to open shared set.', 'error');
      }
    }

    async function acceptSharedSet() {
      const imported = pendingSharedSetImport;
      if (!imported) return;
      pendingSharedSetImport = null;
      closeModal('shared-set');
      imported.folderId = null;
      db.sets.push(imported);
      localStorage.setItem(dataStorageKey(), JSON.stringify(db));
      renderGrid();
      if (currentUser) await pushToCloud();
      goHome();
      showToast(`Imported "${imported.name}".`);
      if (window.location.hash.startsWith('#share-')) history.replaceState(null, '', window.location.pathname + window.location.search);
    }

    function declineSharedSet() {
      pendingSharedSetImport = null;
      closeModal('shared-set');
      if (window.location.hash.startsWith('#share-')) history.replaceState(null, '', window.location.pathname + window.location.search);
    }
    function exportSet() {
      const s = cur(); if (!s) return;
      const payload = setPayloadForSharing(s);
      const safeName = s.name.trim().replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, '_') || 'vocab-set';
      downloadJson(payload, `${safeName}.json`);
    }
    function openSetImport() {
      pickJsonFile(file => importSetFromFile(file));
    }
    function normalizeSet(source, fallbackName) {
      const rawTerms = Array.isArray(source?.terms) ? source.terms : Array.isArray(source?.cards) ? source.cards : [];
      if (!source || !rawTerms.length) throw new Error(t('invalidSet'));
      const terms = rawTerms.map(v => ({
        id: uid(),
        term: String(v.term || v.word || v.front || v.question || '').trim(),
        def: String(v.def || v.definition || v.back || v.answer || '').trim()
      })).filter(v => v.term && v.def);
      if (!terms.length) throw new Error(t('noTermsFound'));
      return {
        id: uid(),
        name: String(source.name || fallbackName || t('importedSet')).trim(),
        color: COLORS[source.color] ? source.color : 'purple',
        folderId: source.folderId || currentFolderId || null,
        termLang: LANGS[source.termLang] ? source.termLang : 'ja',
        defLang: LANGS[source.defLang] ? source.defLang : 'vi',
        terms
      };
    }
    function getSetSource(data) {
      return data?.set || (data?.type === 'wordspark-set' && data?.data) || data;
    }
    function readSetTermsFromFile(file, onSuccess) {
      readJsonFile(file, data => {
        const source = getSetSource(data);
        const imported = normalizeSet(source, file.name.replace(/\.json$/i, ''));
        onSuccess(source, imported.terms);
      }, () => alert(t('importFileError')));
    }
    function importSetFromFile(file) {
      readJsonFile(file, data => {
        const source = getSetSource(data);
        const imported = normalizeSet(source, file.name.replace(/\.json$/i, ''));
        db.sets.push(imported);
        save();
        openSet(imported.id);
      }, () => alert(t('importFileError')));
    }
    function importSetFile(e) {
      const file = e.target.files[0];
      e.target.value = '';
      if (!file) return;
      importSetFromFile(file);
    }
    function exportAllSets() {
      if (!db.sets.length) return alert(t('noSetsExport'));
      const payload = {
        app: 'WordSpark',
        type: 'wordspark-library',
        exportedAt: new Date().toISOString(),
        settings: appSettings,
        folders: db.folders,
        sets: db.sets
      };
      downloadJson(payload, 'wordspark-all-sets.json');
    }
    function openAllSetsImport() {
      pickJsonFile(file => importAllSetsFromFile(file));
    }
    function importAllSetsFromFile(file) {
      readJsonFile(file, data => {
        try {
          const sources = Array.isArray(data?.sets) ? data.sets : (Array.isArray(data) ? data : null);
          if (!sources) throw new Error(t('invalidLibrary'));
          if (data?.settings && typeof data.settings === 'object') {
            appSettings = { ...DEFAULT_SETTINGS, ...data.settings };
            saveAppSettings();
            applyAppSettings();
          }
          const folderMap = new Map();
          if (Array.isArray(data?.folders)) {
            data.folders.forEach(folder => {
              const name = String(folder.name || '').trim();
              if (!name) return;
              const importedFolder = { id: uid(), name };
              db.folders.push(importedFolder);
              folderMap.set(folder.id, importedFolder.id);
            });
          }
          const imported = sources.map((set, idx) => {
            const importedSet = normalizeSet(set, `${t('importedSet')} ${idx + 1}`);
            importedSet.folderId = folderMap.get(set.folderId) || currentFolderId || null;
            return importedSet;
          });
          if (!imported.length) throw new Error(t('noSetsFound'));
          db.sets.push(...imported);
          save();
          currentFolderId = null;
          showPage('home');
          renderGrid();
          alert(`${t('imported')} ${imported.length} ${t('setsInFolder')}.`);
        } catch (err) {
          alert(t('allSetsImportError'));
        }
      }, () => alert(t('allSetsImportError')));
    }
    function importAllSetsFile(e) {
      const file = e.target.files[0];
      e.target.value = '';
      if (!file) return;
      importAllSetsFromFile(file);
    }
    function openCurrentSetImport() {
      document.getElementById('current-set-import-file').click();
    }
    function importIntoCurrentSet(e) {
      const file = e.target.files[0];
      e.target.value = '';
      const s = cur();
      if (!file || !s) return;
      readSetTermsFromFile(file, (source, terms) => {
        s.terms.push(...terms);
        save();
        renderLib();
        alert(`${t('imported')} ${terms.length} ${terms.length === 1 ? t('term') : t('terms')} ${t('into')} ${s.name}.`);
      });
    }

    function setTranslateStatus(msg) {
      document.getElementById('translate-status').textContent = msg || '';
    }
    function scheduleAutoTranslate() {
      clearTimeout(translateTimer);
      if (!document.getElementById('translate-auto').checked) return setTranslateStatus('');
      translateTimer = setTimeout(() => translateTermNow(false), 500);
    }
    async function translateTermNow(force) {
      const term = document.getElementById('input-term').value.trim();
      const defInput = document.getElementById('input-def');
      if (!term) return setTranslateStatus('');
      if (!force && defInput.value.trim() && defInput.value !== lastAutoDef) return;
      const source = document.getElementById('translate-source').value;
      const sourceLang = source === 'ja-Latn' ? 'ja' : source;
      const target = document.getElementById('translate-target').value;
      setTranslateStatus(t('translating'));
      try {
        const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(sourceLang)}&tl=${encodeURIComponent(target)}&dt=t&q=${encodeURIComponent(term)}`;
        const res = await fetch(url);
        if (!res.ok) throw new Error('Translate failed');
        const data = await res.json();
        const translated = (data[0] || []).map(part => part[0]).join('').trim();
        if (!translated) throw new Error('No translation');
        if (force || !defInput.value.trim() || defInput.value === lastAutoDef) {
          defInput.value = translated;
          lastAutoDef = translated;
          setTranslateStatus(t('translated'));
        }
      } catch (err) {
        setTranslateStatus(t('translationUnavailable'));
      }
    }

    function addSingleTerm() {
      const s = cur(); if (!s) return;
      const term = document.getElementById('input-term').value.trim(), def = document.getElementById('input-def').value.trim();
      if (!term || !def) return alert(t('bothTermDef'));
      s.terms.push({ id: uid(), term, def }); save(); renderLib();
      document.getElementById('input-term').value = ''; document.getElementById('input-def').value = '';
      lastAutoDef = ''; setTranslateStatus('');
      document.getElementById('input-term').focus();
    }
    document.getElementById('input-def').addEventListener('keydown', e => { if (e.key === 'Enter') addSingleTerm(); });
    document.getElementById('input-def').addEventListener('input', () => { if (document.getElementById('input-def').value !== lastAutoDef) lastAutoDef = ''; });

    function deleteTerm(i) { const s = cur(); if (!s) return; s.terms.splice(i, 1); save(); renderLib(); }

    function parseImport() {
      const raw = document.getElementById('import-text').value;
      const tv = document.querySelector('input[name="sep-td"]:checked')?.value;
      const tdSep = tv === 'tab' ? '\t' : tv === 'comma' ? ',' : (document.getElementById('custom-td').value || '\t');
      const cv = document.querySelector('input[name="sep-card"]:checked')?.value;
      const cSep = cv === 'newline' ? '\n' : cv === 'semicolon' ? ';' : (document.getElementById('custom-card').value || '\n');
      return raw.split(cSep).map(l => l.trim()).filter(Boolean).map(line => {
        const idx = line.indexOf(tdSep); if (idx === -1) return null;
        return { id: uid(), term: line.slice(0, idx).trim(), def: line.slice(idx + tdSep.length).trim() };
      }).filter(Boolean);
    }
    function updatePreview() {
      const items = parseImport();
      document.getElementById('preview-count').textContent = items.length;
      const c = document.getElementById('preview-items');
      if (!items.length) { c.innerHTML = `<div class="preview-empty">${t('nothingPreview')}</div>`; return; }
      c.innerHTML = items.slice(0, 12).map(v => `<div class="preview-item"><div class="preview-term">${esc(v.term)}</div><div class="preview-def">${esc(v.def)}</div></div>`).join('')
        + (items.length > 12 ? `<div class="preview-empty">…${items.length - 12} ${t('more')}</div>` : '');
    }
    function importTerms() {
      const s = cur(); if (!s) return;
      const items = parseImport(); if (!items.length) return alert(t('nothingImport'));
      s.terms.push(...items); save(); renderLib();
      document.getElementById('import-text').value = ''; updatePreview(); closeModal('add');
    }

    // QUIZ
    function setQuizSettingsOpen(open) {
      document.getElementById('quiz-controls').classList.toggle('collapsed', !open);
      document.getElementById('quiz-settings-toggle').textContent = open ? t('hideSettings') : t('showSettings');
    }
    function toggleQuizSettings() {
      setQuizSettingsOpen(document.getElementById('quiz-controls').classList.contains('collapsed'));
    }
    function getSavedQuiz() {
      try {
        const saved = JSON.parse(localStorage.getItem(QUIZ_SAVE_KEY) || 'null');
        if (!saved || !saved.activeId || !saved.quizState || !Array.isArray(saved.quizState.qs)) return null;
        if (!getSet(saved.activeId) || saved.quizState.cur >= saved.quizState.qs.length) return null;
        normalizeQuizState(saved.quizState);
        return saved;
      } catch {
        return null;
      }
    }
    function normalizeQuizState(state) {
      state.cur = Number.isFinite(state.cur) ? state.cur : 0;
      state.correct = Number.isFinite(state.correct) ? state.correct : 0;
      state.wrong = Number.isFinite(state.wrong) ? state.wrong : 0;
      state.streak = Number.isFinite(state.streak) ? state.streak : 0;
      state.autoNext = typeof state.autoNext === 'boolean' ? state.autoNext : true;
      state.answerPosition = ['bottom', 'inline', 'after'].includes(state.answerPosition) ? state.answerPosition : 'bottom';
      state.autoVoice = state.autoVoice === 'prompt' ? 'prompt' : 'off';
      state.mode = ['choice', 'write', 'flashcard', 'mixed'].includes(state.mode) ? state.mode : 'choice';
      state.nC = Number.isFinite(state.nC) ? state.nC : 4;
      state.answered = false;
      state.qs = state.qs.filter(q => q && q.v && Array.isArray(q.choices));
      state.qs.forEach(q => {
        if (!q.dir) q.dir = 'term2def';
        if (!Array.isArray(q.choices)) q.choices = [];
      });
    }
    function persistQuiz() {
      if (activeId && quizState) localStorage.setItem(QUIZ_SAVE_KEY, JSON.stringify({ activeId, quizState }));
    }
    function clearSavedQuiz() {
      localStorage.removeItem(QUIZ_SAVE_KEY);
    }
    function renderQuizSetupPrompt() {
      applyQuizDefaults();
      const saved = getSavedQuiz();
      const canContinue = saved && saved.activeId === activeId;
      const setName = cur() ? cur().name : 'Quiz';
      document.getElementById('quiz-area').innerHTML = `
    <div class="empty">
      <div class="empty-icon">${esc(setName)}</div>
      <div class="empty-title">${canContinue ? t('continueQuizQuestion') : t('readyQuiz')}</div>
      <div class="empty-sub">${canContinue ? t('continueQuizSub') : t('chooseSettings')}</div>
      <div style="margin-top:1rem;display:flex;gap:10px;justify-content:center;flex-wrap:wrap">
        ${canContinue ? `<button class="btn btn-primary" onclick="continueSavedQuiz()">${t('continueQuiz')}</button><button class="btn" onclick="startFreshQuiz()">${t('startFresh')}</button>` : `<button class="btn btn-primary" onclick="startQuiz()">${t('startQuiz')}</button>`}
        <button class="btn btn-ghost" onclick="goHome()">${t('allSets')}</button>
      </div>
    </div>`;
    }
    function continueSavedQuiz() {
      const saved = getSavedQuiz();
      if (!saved) { alert(t('noSavedQuiz')); renderQuizSetupPrompt(); return; }
      try {
        activeId = saved.activeId; quizState = saved.quizState;
        const s = cur();
        if (!s) { clearSavedQuiz(); alert(t('savedSetMissing')); goHome(); return; }
        document.getElementById('header-badge').textContent = s.name;
        document.getElementById('bc-name').textContent = s.name;
        showPage('set'); showTab('quiz');
        document.body.classList.add('quiz-focus');
        document.getElementById('page-set').classList.add('quiz-active');
        document.getElementById('tc-quiz').classList.add('quiz-running');
        document.getElementById('quiz-area').classList.add('quiz-live');
        if (activeId) window.history.replaceState(null, null, '#set-' + activeId + '-play');
        renderQuiz();
      } catch (err) {
        clearSavedQuiz();
        quizState = null;
        alert(t('savedQuizRestoreError'));
        backToQuizSetup();
      }
    }
    function startFreshQuiz() {
      clearSavedQuiz();
      quizState = null;
      document.getElementById('tc-quiz').classList.remove('quiz-running');
      document.getElementById('quiz-area').classList.remove('quiz-live');
      setQuizSettingsOpen(true);
      startQuiz();
    }
    function backToQuizSetup() {
      clearTimeout(quizTimer);
      clearTimeout(voiceTimer);
      persistQuiz();
      quizState = null;
      document.body.classList.remove('quiz-focus');
      document.getElementById('page-set').classList.remove('quiz-active');
      document.getElementById('tc-quiz').classList.remove('quiz-running');
      document.getElementById('quiz-area').classList.remove('quiz-live');
      setQuizSettingsOpen(true);
      renderQuizSetupPrompt();
      if (activeId) window.history.replaceState(null, null, '#set-' + activeId + '-quiz');
    }
    function startQuiz() {
      try {
        clearTimeout(quizTimer);
        clearTimeout(voiceTimer);
        if (!activeId && db.sets.length) activeId = db.sets[0].id;
        const s = cur();
        if (!s) { alert(t('openSetFirst')); goHome(); return; }
        if (s.terms.length < 2) { alert(t('addTwoTerms')); return; }
        beginQuiz(s.terms);
      } catch (err) {
        const msg = err && err.message ? err.message : t('unknownError');
        document.getElementById('quiz-area').innerHTML = `<div class="empty"><div class="empty-title">${t('couldNotStart')}</div><div class="empty-sub">${esc(msg)}</div><div style="margin-top:1rem"><button class="btn btn-primary" onclick="backToQuizSetup()">${t('backSetup')}</button></div></div>`;
      }
    }
    function startWrongQuiz() {
      if (!quizState) return;
      const terms = quizState.qs.filter(q => q.userOk === false).map(q => q.v);
      if (!terms.length) { alert(t('noWrongAnswers')); return; }
      beginQuiz(terms);
    }
    function makeQuizQuestion(v, dir, nC, shuffleAnswers = true, mode = 'choice') {
      const s = cur();
      const resolvedDir = dir === 'random' ? (Math.random() < 0.5 ? 'term2def' : 'def2term') : dir;
      const resolvedMode = mode === 'mixed' ? (Math.random() < 0.5 ? 'choice' : 'write') : mode;
      const distractors = shuffle(s.terms.filter(w => w.id !== v.id)).slice(0, nC - 1);
      const choices = shuffleAnswers ? shuffle([v, ...distractors]) : [v, ...distractors];
      return { v, choices, dir: resolvedDir, mode: resolvedMode };
    }
    function expectedAnswer(q) {
      return q.dir === 'term2def' ? q.v.def : q.v.term;
    }
    function normalizeAnswer(s) {
      return String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
    }
    function setSpeechLang(kind) {
      const s = cur();
      return kind === 'term' ? (s?.termLang || 'ja') : (s?.defLang || 'vi');
    }
    function speechLangForQuestion(q, textRole) {
      if (textRole === 'prompt') return q.dir === 'term2def' ? setSpeechLang('term') : setSpeechLang('def');
      return q.dir === 'term2def' ? setSpeechLang('def') : setSpeechLang('term');
    }
    function speechArg(text) {
      return encodeURIComponent(String(text || ''));
    }
    function guessSpeechLang(text, preferredLang) {
      if (preferredLang && preferredLang !== 'auto' && SPEECH_LANGS[preferredLang]) return SPEECH_LANGS[preferredLang];
      const s = String(text || '');
      if (/[\u3040-\u30ff\u3400-\u9fff]/.test(s)) return 'ja-JP';
      if (/[ăâêôơưđĂÂÊÔƠƯĐáàảãạấầẩẫậắằẳẵặéèẻẽẹếềểễệíìỉĩịóòỏõọốồổỗộớờởỡợúùủũụứừửữựýỳỷỹỵ]/.test(s)) return 'vi-VN';
      return 'en-US';
    }
    function pickSpeechVoice(lang) {
      const voices = window.speechSynthesis.getVoices();
      return voices.find(v => v.lang === lang) || voices.find(v => v.lang && v.lang.startsWith(lang.split('-')[0])) || voices[0] || null;
    }
    function speakText(encodedText, langCode) {
      const text = decodeURIComponent(encodedText || '').trim();
      if (!text) return;
      if (!('speechSynthesis' in window)) return alert(t('voiceUnsupported'));
      const speakNow = () => {
        const lang = guessSpeechLang(text, langCode);
        const utterance = new SpeechSynthesisUtterance(text);
        const voice = pickSpeechVoice(lang);
        if (voice) utterance.voice = voice;
        utterance.lang = voice?.lang || lang;
        utterance.volume = 1;
        utterance.rate = 0.82;
        utterance.pitch = 1;
        window.speechSynthesis.cancel();
        if (window.speechSynthesis.paused) window.speechSynthesis.resume();
        window.speechSynthesis.speak(utterance);
      };
      if (!window.speechSynthesis.getVoices().length) {
        window.speechSynthesis.onvoiceschanged = () => {
          window.speechSynthesis.onvoiceschanged = null;
          speakNow();
        };
        setTimeout(speakNow, 250);
        return;
      }
      speakNow();
    }
    function playTone(freq, start, duration, gain) {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = audioCtx.createOscillator();
      const vol = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, audioCtx.currentTime + start);
      vol.gain.setValueAtTime(0.0001, audioCtx.currentTime + start);
      vol.gain.exponentialRampToValueAtTime(gain, audioCtx.currentTime + start + 0.015);
      vol.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + start + duration);
      osc.connect(vol).connect(audioCtx.destination);
      osc.start(audioCtx.currentTime + start);
      osc.stop(audioCtx.currentTime + start + duration + 0.02);
    }
    const QUIZ_SOUND_EFFECTS = {
      correct: new Audio('assets/sounds/correct-answer.mp3'),
      wrong: new Audio('assets/sounds/wrong-answer.mp3')
    };

    function playImportedQuizSound(name) {
      const sound = QUIZ_SOUND_EFFECTS[name];
      if (!sound) return false;
      try {
        sound.currentTime = 0;
        const playPromise = sound.play();
        if (playPromise?.catch) playPromise.catch(() => { });
        return true;
      } catch {
        return false;
      }
    }

    function playAnswerSound(ok) {
      const playedImportedSound = playImportedQuizSound(ok ? 'correct' : 'wrong');
      if (playedImportedSound) return;

      try {
        if (!('AudioContext' in window || 'webkitAudioContext' in window)) return;
        if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        if (audioCtx.state === 'suspended') audioCtx.resume();
        if (ok) {
          playTone(660, 0, 0.09, 0.08);
          playTone(880, 0.08, 0.12, 0.07);
        } else {
          playTone(220, 0, 0.12, 0.08);
          playTone(165, 0.11, 0.16, 0.06);
        }
      } catch { }
    }
    function langOptions(selected) {
      return Object.keys(LANGS).map(value => `<option value="${value}"${value === selected ? ' selected' : ''}>${esc(langName(value))}</option>`).join('');
    }
    function updateLiveQuizSetting(kind, value) {
      clearTimeout(voiceTimer);
      const s = cur();
      if (kind === 'termLang' && s) { s.termLang = value; save(); if (quizState) renderQuiz(); return; }
      if (kind === 'defLang' && s) { s.defLang = value; save(); if (quizState) renderQuiz(); return; }
      if (!quizState) return;
      if (kind === 'autoVoice') {
        quizState.autoVoice = value;
        persistQuiz();
        if (value === 'prompt' && !quizState.answered) {
          const q = quizState.qs[quizState.cur];
          const prompt = q.dir === 'term2def' ? q.v.term : q.v.def;
          speakText(speechArg(prompt), speechLangForQuestion(q, 'prompt'));
        }
        return;
      }
      if (kind === 'autoNext') {
        quizState.autoNext = value === 'on';
        persistQuiz();
        return;
      }
      if (kind === 'answerPosition') {
        quizState.answerPosition = value;
        persistQuiz();
        renderQuiz();
      }
    }
    function toggleFlashcard() {
      if (!quizState) return;
      const el = document.getElementById('flashcard-inner');
      if (!el) return;
      el.classList.toggle('is-flipped');
      const q = quizState.qs[quizState.cur];
      if (!q.flashcardRevealed) {
        q.flashcardRevealed = true;
        q.userOk = true;
        quizState.correct++;
        persistQuiz();
      }
    }
    function revealFlashcard() {
      toggleFlashcard();
    }
    function flashcardPrev() {
      clearTimeout(quizTimer);
      clearTimeout(voiceTimer);
      if (quizState.cur > 0) {
        quizState.cur--;
        persistQuiz();
        renderQuiz();
      }
    }
    function flashcardNext() {
      clearTimeout(quizTimer);
      clearTimeout(voiceTimer);
      const q = quizState.qs[quizState.cur];
      if (!q.flashcardRevealed) {
        q.flashcardRevealed = true;
        q.userOk = true;
        quizState.correct++;
      }
      quizState.cur++;
      quizState.answered = false;
      persistQuiz();
      renderQuiz();
    }
    function beginQuiz(terms) {
      const s = cur(); if (!s) return;
      showPage('set');
      document.getElementById('tc-library').style.display = 'none';
      document.getElementById('tc-quiz').style.display = 'block';
      document.getElementById('tab-library').classList.remove('active');
      document.getElementById('tab-quiz').classList.add('active');
      document.body.classList.add('quiz-focus');
      document.getElementById('page-set').classList.add('quiz-active');
      document.getElementById('tc-quiz').classList.add('quiz-running');
      document.getElementById('quiz-area').classList.add('quiz-live');
      const nC = Math.min(parseInt(document.getElementById('quiz-choices')?.value || '4'), s.terms.length);
      const dir = document.getElementById('quiz-direction')?.value || 'term2def';
      const autoNext = (document.getElementById('quiz-auto-next')?.value || 'on') === 'on';
      const answerPosition = document.getElementById('quiz-answer-position')?.value || 'bottom';
      const autoVoice = document.getElementById('quiz-auto-voice')?.value || 'off';
      const modeEl = document.getElementById('quiz-mode');
      const mode = modeEl?.value || (quizState?.mode) || 'choice';
      const shuffleAnswers = (document.getElementById('quiz-shuffle-answers')?.value || 'on') === 'on';
      const quizTerms = (document.getElementById('quiz-shuffle')?.value || 'on') === 'on' ? shuffle(terms) : [...terms];
      const qs = quizTerms.map(v => makeQuizQuestion(v, dir, nC, shuffleAnswers, mode));
      quizState = { qs, cur: 0, correct: 0, wrong: 0, streak: 0, answered: false, autoNext, answerPosition, autoVoice, nC, mode, shuffleAnswers };
      persistQuiz();
      if (activeId) window.history.replaceState(null, null, '#set-' + activeId + '-play');
      renderQuiz();
    }
    function renderQuizProgress(currentIndex, total) {
      const safeTotal = Math.max(total, 1);
      const currentValue = Math.min(currentIndex + 1, safeTotal);
      const segments = Array.from({ length: safeTotal }, (_, index) => {
        const state = index < currentIndex ? ' complete' : index === currentIndex ? ' current' : '';
        return `<span class="progress-bar-segment${state}"></span>`;
      }).join('');
      return `<div class="progress-bar-wrap" role="progressbar" aria-valuemin="1" aria-valuemax="${safeTotal}" aria-valuenow="${currentValue}" aria-label="Quiz progress">${segments}</div>`;
    }
    function renderQuiz() {
      clearTimeout(voiceTimer);
      const a = document.getElementById('quiz-area'), { qs, streak } = quizState;
      const currentIndex = quizState.cur;
      if (currentIndex >= qs.length) { clearSavedQuiz(); renderScore(); return; }
      const q = qs[currentIndex], progressHtml = renderQuizProgress(currentIndex, qs.length);
      quizState.answered = typeof q.userChoiceIndex === 'number' || typeof q.writtenAnswer === 'string';
      const prompt = q.dir === 'term2def' ? q.v.term : q.v.def;
      const label = q.dir === 'term2def' ? t('whatDefinition') : t('whichTerm');
      const choicesHtml = `<div class="choices">${q.choices.map((c, i) => {
        const ans = q.dir === 'term2def' ? c.def : c.term;
        const ansLang = speechLangForQuestion(q, 'answer');
        const isAnswered = typeof q.userChoiceIndex === 'number';
        const isCorrectChoice = c.id === q.v.id;
        const isPicked = q.userChoiceIndex === i;
        const stateClass = isAnswered
          ? ` disabled ${isPicked && !q.userOk ? 'wrong ' : ''}${isCorrectChoice ? (q.userOk && isPicked ? 'correct' : 'reveal') : ''}`
          : '';
        return `<div class="choice-wrap"><button class="choice${stateClass}" onclick="answerQuiz(${i})" id="ch-${i}"><span class="choice-letter">${i + 1}</span>${esc(ans)}</button><button class="speak-btn" title="${t('play')} ${esc(langName(ansLang) || 'audio')}" onclick="speakText('${speechArg(ans)}','${ansLang}')">🔊</button></div>`;
      }).join('')}</div>`;
      const promptLang = speechLangForQuestion(q, 'prompt');
      const correctLang = speechLangForQuestion(q, 'answer');
      const s = cur();
      const liveSettings = `
    <div class="live-settings">
      <div class="live-setting">
        <label>${t('termVoiceLive')}</label>
        <select class="quiz-select" onchange="updateLiveQuizSetting('termLang',this.value)">${langOptions(s?.termLang || 'ja')}</select>
      </div>
      <div class="live-setting">
        <label>${t('definitionVoiceLive')}</label>
        <select class="quiz-select" onchange="updateLiveQuizSetting('defLang',this.value)">${langOptions(s?.defLang || 'vi')}</select>
      </div>
      <div class="live-setting">
        <label>${t('autoplay')}</label>
        <select class="quiz-select" onchange="updateLiveQuizSetting('autoVoice',this.value)">
          <option value="off"${quizState.autoVoice === 'off' ? ' selected' : ''}>${t('manual')}</option>
          <option value="prompt"${quizState.autoVoice === 'prompt' ? ' selected' : ''}>${t('promptOnly')}</option>
        </select>
      </div>
      <div class="live-setting">
        <label>${t('answers')}</label>
        <select class="quiz-select" onchange="updateLiveQuizSetting('answerPosition',this.value)">
          <option value="bottom"${quizState.answerPosition === 'bottom' ? ' selected' : ''}>${t('bottomPosition')}</option>
          <option value="inline"${quizState.answerPosition === 'inline' ? ' selected' : ''}>${t('inlinePosition')}</option>
          <option value="after"${quizState.answerPosition === 'after' ? ' selected' : ''}>${t('afterSubmitPosition')}</option>
        </select>
      </div>
      <div class="live-setting">
        <label>${t('next')}</label>
        <select class="quiz-select" onchange="updateLiveQuizSetting('autoNext',this.value)">
          <option value="on"${quizState.autoNext ? ' selected' : ''}>${t('auto')}</option>
          <option value="off"${!quizState.autoNext ? ' selected' : ''}>${t('manual')}</option>
        </select>
      </div>
    </div>`;
      const effectiveMode = q.mode || quizState.mode;
      const isFlashcard = effectiveMode === 'flashcard';
      if (isFlashcard) {
        const answer = expectedAnswer(q);
        const answerLang = speechLangForQuestion(q, 'answer');
        const alreadyFlipped = false;
        a.innerHTML = `
    <div class="quiz-live-top"><button class="btn btn-ghost btn-sm" onclick="backToQuizSetup()">${t('backToSetup')}</button></div>
    ${liveSettings}
    ${progressHtml}
    <div class="flashcard-scene" onclick="toggleFlashcard()">
      <div class="flashcard-flip${alreadyFlipped ? ' is-flipped' : ''}" id="flashcard-inner">
        <div class="flashcard-face flashcard-face--front">
          <div class="quiz-progress">${currentIndex + 1} / ${qs.length}</div>
          <div class="flashcard-label">${label}</div>
          <div class="quiz-prompt">${esc(prompt)}</div>
          <button class="speak-btn prompt-speak" title="${t('play')}" onclick="event.stopPropagation();speakText('${speechArg(prompt)}','${promptLang}')">🔊</button>
          ${streak >= 3 ? `<div class="quiz-streak"><span class="streak-fire">🔥</span> ${streak} streak!</div>` : ''}
          <div class="flashcard-hint">🔄 ${t('revealAnswer')}</div>
        </div>
        <div class="flashcard-face flashcard-face--back">
          <div class="quiz-progress">${currentIndex + 1} / ${qs.length}</div>
          <div class="flashcard-label">${t('correctAnswer')}</div>
          <div class="quiz-prompt">${esc(answer)}</div>
          <button class="speak-btn prompt-speak" title="${t('play')}" onclick="event.stopPropagation();speakText('${speechArg(answer)}','${answerLang}')">🔊</button>
          <div class="flashcard-hint">🔄 ${label}</div>
        </div>
      </div>
    </div>
    <div class="flashcard-nav">
      <button class="btn" onclick="flashcardPrev()"${currentIndex <= 0 ? ' disabled' : ''}>${t('previousQ')}</button>
      <div class="flashcard-counter">${currentIndex + 1} / ${qs.length}</div>
      <button class="btn btn-primary" onclick="flashcardNext()">${t('nextArrow')}</button>
    </div>
    <div class="quiz-actions" style="justify-content:center">
      <button class="btn btn-ghost" onclick="startQuiz()">${t('restartR')}</button>
    </div>`;
        if (quizState.autoVoice === 'prompt') {
          voiceTimer = setTimeout(() => speakText(speechArg(prompt), promptLang), 350);
        }
        return;
      }
      const answerArea = effectiveMode === 'write'
          ? (quizState.answered
            ? `<div class="written-review"><div><strong>${t('yourAnswer')}</strong> ${esc(q.writtenAnswer)}</div><div><strong>${t('correctAnswer')}</strong> ${esc(expectedAnswer(q))}</div></div>`
            : `<div class="written-answer"><input class="form-input" id="written-answer" placeholder="${t('typeAnswer')}" onkeydown="if(event.key==='Enter')submitWrittenAnswer()"><button class="btn btn-primary" onclick="submitWrittenAnswer()">${t('submit')}</button></div>`)
          : choicesHtml;
      const showInlineAnswer = quizState.answerPosition === 'inline';
      const showAfterAnswer = quizState.answerPosition === 'after' && quizState.answered;
      a.innerHTML = `
    <div class="quiz-live-top"><button class="btn btn-ghost btn-sm" onclick="backToQuizSetup()">${t('backToSetup')}</button></div>
    ${liveSettings}
    ${progressHtml}
    <div class="quiz-card">
      <div class="quiz-progress">${currentIndex + 1} / ${qs.length}</div>
      <div class="quiz-prompt-label">${label}</div>
      <div class="quiz-prompt">${esc(prompt)}</div>
      <button class="speak-btn prompt-speak" title="${t('play')} ${esc(langName(promptLang) || 'prompt audio')}" onclick="speakText('${speechArg(prompt)}','${promptLang}')">🔊</button>
      ${streak >= 3 ? `<div class="quiz-streak"><span class="streak-fire">🔥</span> ${streak} streak!</div>` : ''}
      ${showInlineAnswer ? answerArea : ''}
    </div>
    <div class="quiz-result-banner${quizState.answered ? ' show ' + (q.userOk ? 'correct' : 'wrong') : ''}" id="rb">${quizState.answered ? (q.userOk ? t('correct') : t('incorrectHighlighted')) : ''}</div>
    ${quizState.answerPosition === 'bottom' || showAfterAnswer || (!quizState.answered && quizState.answerPosition !== 'inline') ? answerArea : ''}
    <div class="quiz-actions" id="qa" style="display:${quizState.answered ? 'flex' : 'none'}">
      ${currentIndex > 0 ? `<button class="btn" onclick="prevQ()">${t('previousQ')}</button>` : ''}
      <button class="btn btn-primary" onclick="nextQ()">${t('nextArrow')}</button>
      <button class="btn btn-ghost" onclick="startQuiz()">${t('restartR')}</button>
    </div>`;
      if ((q.mode || quizState.mode) === 'write' && !quizState.answered) setTimeout(() => document.getElementById('written-answer')?.focus(), 0);
      if (quizState.autoVoice === 'prompt' && !quizState.answered) {
        voiceTimer = setTimeout(() => speakText(speechArg(prompt), promptLang), 350);
      }
    }
    function answerQuiz(i) {
      if (quizState.answered) return; quizState.answered = true;
      const q = quizState.qs[quizState.cur], ok = q.choices[i].id === q.v.id;
      q.userChoiceIndex = i; q.userOk = ok;
      finishAnswer(q, ok);
      document.querySelectorAll('.choice').forEach((b, j) => {
        b.classList.add('disabled');
        if (q.choices[j].id === q.v.id) b.classList.add(ok && j === i ? 'correct' : 'reveal');
      });
      document.getElementById('ch-' + i).classList.add(ok ? 'correct' : 'wrong');
    }
    function submitWrittenAnswer() {
      if (quizState.answered) return;
      const q = quizState.qs[quizState.cur];
      const input = document.getElementById('written-answer');
      const answer = input.value.trim();
      if (!answer) return;
      const ok = normalizeAnswer(answer) === normalizeAnswer(expectedAnswer(q));
      q.writtenAnswer = answer; q.userOk = ok;
      quizState.answered = true;
      finishAnswer(q, ok);
      renderQuiz();
    }
    function finishAnswer(q, ok) {
      playAnswerSound(ok);
      if (ok) { quizState.correct++; quizState.streak++; }
      else {
        quizState.wrong++; quizState.streak = 0;
        const retry = makeQuizQuestion(q.v, q.dir, quizState.nC || q.choices.length, quizState.shuffleAnswers, quizState.mode);
        retry.retryOf = q.v.id;
        const insertAt = Math.min(quizState.cur + 6, quizState.qs.length);
        quizState.qs.splice(insertAt, 0, retry);
      }
      persistQuiz();
      const rb = document.getElementById('rb');
      rb.className = 'quiz-result-banner show ' + (ok ? 'correct' : 'wrong');
      rb.textContent = ok ? (quizState.autoNext ? t('movingNext') : t('correct')) : `${t('incorrectCorrect')} ${expectedAnswer(q)}. ${t('appearAgain')}`;
      if (ok && quizState.autoNext) quizTimer = setTimeout(nextQ, 650);
      else document.getElementById('qa').style.display = 'flex';
    }
    function nextQ() { clearTimeout(quizTimer); clearTimeout(voiceTimer); quizState.cur++; quizState.answered = false; persistQuiz(); renderQuiz(); }
    function prevQ() { clearTimeout(quizTimer); clearTimeout(voiceTimer); if (quizState.cur > 0) { quizState.cur--; quizState.answered = false; persistQuiz(); renderQuiz(); } }
    document.addEventListener('keydown', e => {
      if (!quizState) return;
      if (e.target.closest('textarea, select, [contenteditable="true"]')) return;
      if (e.target.closest('input') && e.target.id !== 'written-answer') return;
      if (e.target.id === 'written-answer' && e.key !== 'Enter') return;
      const key = e.key.toLowerCase();
      const q = quizState.qs[quizState.cur];
      const effectiveMode = q ? (q.mode || quizState.mode) : quizState.mode;
      if (effectiveMode === 'flashcard') {
        if (key === ' ' || key === 'f') { e.preventDefault(); toggleFlashcard(); return; }
        if (key === 'arrowleft' || key === 'q') { e.preventDefault(); flashcardPrev(); return; }
        if (key === 'arrowright' || key === 'e' || key === 'enter') { e.preventDefault(); flashcardNext(); return; }
        if (key === 'r') { startQuiz(); return; }
        return;
      }
      if (key === 'q') {
        prevQ();
        return;
      }
      if (key === 'r') {
        startQuiz();
        return;
      }
      if ((key === 'e' || e.key === 'Enter') && quizState.answered) {
        const nextButton = document.querySelector('#qa .btn-primary');
        if (nextButton && nextButton.offsetParent !== null) nextQ();
        return;
      }
      if (quizState.answered) return;
      const n = parseInt(e.key, 10);
      if (n >= 1 && q && n <= q.choices.length) answerQuiz(n - 1);
    });
    function renderScore() {
      const { correct, wrong, qs } = quizState, pct = Math.round(correct / qs.length * 100);
      const em = pct >= 90 ? '🏆' : pct >= 70 ? '🌟' : pct >= 50 ? '👍' : '💪';
      const missed = qs.filter(q => q.userOk === false);
      const reviewHtml = missed.length ? `
      <div class="review-list">
        <div class="review-title">${t('reviewIncorrect')}</div>
        ${missed.map((q, idx) => {
        const prompt = q.dir === 'term2def' ? q.v.term : q.v.def;
        const correctAnswer = q.dir === 'term2def' ? q.v.def : q.v.term;
        const picked = q.choices[q.userChoiceIndex];
        const yourAnswer = q.writtenAnswer || (picked ? (q.dir === 'term2def' ? picked.def : picked.term) : t('noAnswer'));
        return `<div class="review-item">
            <div class="review-prompt">${idx + 1}. ${esc(prompt)}</div>
            <div class="review-line"><strong>${t('yourAnswer')}</strong> ${esc(yourAnswer)}</div>
            <div class="review-line"><strong>${t('correctAnswer')}</strong> ${esc(correctAnswer)}</div>
          </div>`;
      }).join('')}
      </div>`: '';
      document.getElementById('quiz-area').innerHTML = `
    <div class="score-screen">
      <div style="font-size:2.5rem;margin-bottom:0.5rem">${em}</div>
      <div class="score-label">${t('score')}</div>
      <div class="score-big">${pct}%</div>
      <div class="score-detail">
        <div class="score-stat"><div class="score-stat-n correct-n">${correct}</div><div class="score-stat-l">${t('correctLabel')}</div></div>
        <div class="score-stat"><div class="score-stat-n wrong-n">${wrong}</div><div class="score-stat-l">${t('wrongLabel')}</div></div>
        <div class="score-stat"><div class="score-stat-n">${qs.length}</div><div class="score-stat-l">${t('totalLabel')}</div></div>
      </div>
      <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap">
        <button class="btn btn-primary" onclick="startQuiz()">${t('tryAgain')}</button>
        ${missed.length ? `<button class="btn btn-primary" onclick="startWrongQuiz()">${t('quizWrong')}</button>` : ''}
        <button class="btn" onclick="backToQuizSetup()">${t('backSetup')}</button>
        <button class="btn" onclick="showTab('library')">${t('backTerms')}</button>
        <button class="btn btn-ghost" onclick="goHome()">${t('allSets')}</button>
      </div>
      ${reviewHtml}
    </div>`;
    }

    function restoreSavedQuizOffer() {
      const saved = getSavedQuiz();
      if (!saved) { renderGrid(); return; }
      activeId = saved.activeId;
      const s = cur();
      document.getElementById('header-badge').textContent = s.name;
      document.getElementById('bc-name').textContent = s.name;
      showPage('set');
      renderLib();
      showTab('quiz');
    }

    Object.assign(window, {
      acceptSharedSet,
      addSingleTerm,
      answerQuiz,
      backToQuizSetup,
      closeModal,
      confirmDelete,
      confirmDeleteFolder,
      continueSavedQuiz,
      declineSharedSet,
      deleteTerm,
      exportAllSets,
      exportSet,
      filterQuizLaunchSets,
      goHome,
      handleAuth,
      handleSocialAuth,
      handleLogout,
      importAllSetsFile,
      importIntoCurrentSet,
      importSetFile,
      importTerms,
      launchQuizFromHome,
      openAddModal,
      openAddSetsToFolder,
      openAllSetsImport,
      openCurrentSetImport,
      openDeleteFolderModal,
      openDeleteModal,
      openFolder,
      openFolderModal,
      openLoginPage,
      openLogoutPage,
      openNewSetModal,
      openQuizLauncher,
      openRenameFolderModal,
      openRenameForId,
      openRenameModal,
      openSet,
      openSetImport,
      shareSetOnline,
      pickColor,
      renderGrid,
      revealFlashcard,
      toggleFlashcard,
      flashcardPrev,
      flashcardNext,
      runSettingsDataAction,
      saveFolder,
      saveRenameFolder,
      saveSet,
      saveSetsToFolder,
      setAuthMode,
      setUiLanguage,
      showPage,
      showTab,
      skipAuth,
      speakText,
      startFreshQuiz,
      startQuiz,
      startWrongQuiz,
      submitWrittenAnswer,
      switchMTab,
      toggleAuthMode,
      toggleQuizSettings,
      toggleSettingsMenu,
      translateTermNow,
      updateAppSetting,
      updateLiveQuizSetting,
      updatePreview,
      updateQuizModeControls
    });

    try {
      applyAppSettings();
      applyUiLanguage();
      bindAuthModeControls();
      bindAuthInputs();
      window.__wordsparkAppReady = true;
    } catch (err) {
      console.error('App init failed:', err);
      const authError = document.getElementById('auth-error');
      if (authError) {
        authError.textContent = 'App failed to initialize. Please hard refresh. ' + (err?.message || err);
        authError.className = 'auth-error show';
      }
      throw err;
    }

    function checkHashRoute() {
      const hash = window.location.hash.substring(1);
      if (hash.startsWith('share-')) {
        importSharedSetFromUrl(hash.substring(6));
      } else if (hash.startsWith('set-')) {
        let id = hash.substring(4);
        let isQuiz = false;
        let isPlay = false;
        if (id.endsWith('-play')) {
          isPlay = true;
          id = id.substring(0, id.length - 5);
        } else if (id.endsWith('-quiz')) {
          isQuiz = true;
          id = id.substring(0, id.length - 5);
        }
        if (getSet(id)) {
          openSet(id);
          if (isPlay) {
            const saved = getSavedQuiz();
            if (saved && saved.activeId === id) {
              continueSavedQuiz();
            } else {
              showTab('quiz');
            }
          } else if (isQuiz) {
            showTab('quiz');
          }
        }
      } else if (hash.startsWith('folder-')) {
        const id = hash.substring(7);
        if (getFolder(id)) openFolder(id);
      }
    }

    window.addEventListener('hashchange', checkHashRoute);

    function scheduleCloudPull() {
      setTimeout(() => {
        pullFromCloud().catch(err => {
          setSyncStatus('âœ• ' + t('syncError'), false);
          console.error('Sync pull error:', err);
        });
      }, 0);
    }

    supabaseClient.auth.onAuthStateChange((event, session) => {
      if (session?.user) {
        currentUser = session.user;
        useStoredDbForCurrentUser();
        updateHeaderAuth();
        const authPage = document.getElementById('page-auth');
        if (authPage && authPage.classList.contains('visible')) {
          window.__wordsparkForceEnterHome?.(session);
        }
        scheduleCloudPull();
      } else {
        const storedSession = loadStoredAuthSession();
        if (storedSession?.user) {
          currentUser = storedSession.user;
          useStoredDbForCurrentUser();
          updateHeaderAuth();
          const authPage = document.getElementById('page-auth');
          if (authPage && authPage.classList.contains('visible')) {
            window.__wordsparkForceEnterHome?.(storedSession);
          }
          scheduleCloudPull();
          return;
        }
        currentUser = null;
        useStoredDbForCurrentUser();
        updateHeaderAuth();
      }
    });
    // Check auth state on load
    (async () => {
      try {
        const oauthResult = await supabaseClient.auth.exchangeOAuthSessionFromUrl?.();
        if (oauthResult?.error) showAuthError(friendlyAuthError(oauthResult.error));
        const oauthSession = oauthResult?.data?.session;
        const { data: { session: storedSession } = {} } = await supabaseClient.auth.getSession();
        const session = storedSession || oauthSession || loadStoredAuthSession();
        if (currentRoute() === 'login') {
          if (session?.user) {
            currentUser = session.user;
            useStoredDbForCurrentUser();
            updateHeaderAuth();
            window.location.replace(rootFile(ROUTES.home));
            return;
          }
          currentUser = null;
          useStoredDbForCurrentUser();
          updateHeaderAuth();
          showAuthPage({ updateRoute: false });
          return;
        }
        if (session?.user) {
          currentUser = session.user;
          useStoredDbForCurrentUser();
          updateHeaderAuth();
          setRoute(ROUTES.home);
          window.__wordsparkForceEnterHome?.(session);
          if (!window.__wordsparkForceEnterHome) { showPage('home'); renderGrid(); }
          await pullFromCloud();
          checkHashRoute();
        } else {
          currentUser = null;
          useStoredDbForCurrentUser();
          updateHeaderAuth();
          await applyRoute();
        }
      } catch (err) {
        console.warn('Auth startup failed:', err);
        currentUser = null;
        useStoredDbForCurrentUser();
        updateHeaderAuth();
        await applyRoute();
      }
    })();
