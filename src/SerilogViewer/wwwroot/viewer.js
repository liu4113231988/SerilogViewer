(() => {
    const uiProps = document.getElementById('serilog-ui-props');
    const { routePrefix } = JSON.parse(decodeURIComponent(uiProps.textContent));
    const apiPath = `/${routePrefix.split('/').filter(Boolean).join('/')}/api/`.toLowerCase();

    const controls = document.createElement('div');
    controls.className = 'viewer-controls';

    const error = document.createElement('div');
    error.className = 'viewer-error';
    error.setAttribute('role', 'alert');
    error.hidden = true;

    const logout = document.createElement('a');
    logout.href = '/logout';
    logout.className = 'viewer-button';
    logout.textContent = '退出登录';

    controls.append(error, logout);
    document.body.append(controls);

    const fetchResponse = window.fetch.bind(window);
    let latestLogRequest = 0;
    let signingIn = false;

    window.fetch = async (input, options) => {
        const url = new URL(input instanceof Request ? input.url : input, document.baseURI);
        const path = url.pathname.toLowerCase();
        const logQuery = url.origin === location.origin && (path === `${apiPath}logs` || path === `${apiPath}logs/`);
        const requestId = logQuery ? ++latestLogRequest : 0;
        const response = await fetchResponse(input, options);

        if (url.origin === location.origin && path.startsWith(apiPath) && response.status === 401) {
            if (!signingIn) {
                signingIn = true;
                const returnUrl = location.pathname + location.search + location.hash;
                location.replace(`/login?${new URLSearchParams({ returnUrl })}`);
            }
        } else if (logQuery && response.ok && requestId === latestLogRequest) {
            error.hidden = true;
        } else if (logQuery && response.headers.get('content-type')?.includes('application/problem+json')) {
            const problem = await response.clone().json().catch(() => null);
            if (problem?.title && requestId === latestLogRequest) {
                error.textContent = problem.traceId ? `${problem.title} 请求编号 ${problem.traceId}` : problem.title;
                error.hidden = false;
            }
        }

        return response;
    };
})();
