(() => {
    const element = id => document.getElementById(id);
    const viewer = element('log-viewer');
    const form = element('filters');
    const fields = form.elements;
    const source = fields.namedItem('key');
    const startDate = fields.namedItem('startDate');
    const endDate = fields.namedItem('endDate');
    const sort = element('sort-on');
    const direction = element('sort-by');
    const pageSize = element('page-size');
    const table = element('table-wrap');
    const rows = element('log-rows');
    const timezone = element('timezone');
    const refreshInterval = element('refresh-interval');
    const statePanel = element('result-state');
    const resultTotal = element('result-total');
    const dialog = element('log-detail');
    const detail = element('detail-content');
    const first = element('first-page');
    const previous = element('previous-page');
    const next = element('next-page');
    const last = element('last-page');
    const textFilters = ['key', 'search', 'level'];
    const defaults = { key: '', search: '', level: '', startDate: '', endDate: '', sortOn: 'Timestamp', sortBy: 'Desc', count: '25', page: 1 };
    const levels = new Map(Array.from(fields.namedItem('level').options, option => [option.value, option.textContent]));
    const number = new Intl.NumberFormat('zh-CN');
    const dateTimeOptions = {
        year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit'
    };
    const localTime = new Intl.DateTimeFormat('sv-SE', dateTimeOptions);
    const utcTime = new Intl.DateTimeFormat('sv-SE', { ...dateTimeOptions, timeZone: 'UTC' });
    const standardFields = new Set(['rowNo', 'timestamp', 'level', 'message', 'exception', 'properties', 'propertyType']);
    let activeQuery = { ...defaults };
    let request;
    let pageCount = 0;
    let autoRefresh;
    let showUtc = false;

    function make(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    }

    function showState(state, text, retry) {
        statePanel.dataset.state = state;
        statePanel.hidden = !text;
        statePanel.replaceChildren();
        if (!text) return;
        const message = make('p', '', text);
        if (state === 'error') message.setAttribute('role', 'alert');
        statePanel.append(message);
        if (retry) {
            const button = make('button', 'button', '重试');
            button.type = 'button';
            button.addEventListener('click', retry);
            statePanel.append(button);
        }
    }

    async function getJson(endpoint, parameters, signal) {
        const url = new URL(viewer.dataset.api + endpoint, location.origin);
        if (parameters) url.search = parameters;
        const response = await fetch(url, { signal, cache: 'no-store' });
        if (response.status === 401) {
            const login = new URL(viewer.dataset.login, location.origin);
            login.searchParams.set('returnUrl', location.pathname + location.search);
            location.replace(login);
            return;
        }
        if (!response.ok) {
            const problem = await response.json().catch(() => null);
            const message = problem?.title || (response.status === 403 ? '当前账号无法访问日志。' : '无法读取日志，请重试。');
            throw new Error(problem?.traceId ? `${message} 请求编号 ${problem.traceId}` : message);
        }
        return response.json();
    }

    function choose(select, value, fallback) {
        return Array.from(select.options).some(option => option.value === value) ? value : fallback;
    }

    function dateInputValue(value) {
        if (!value) return '';
        const date = new Date(value);
        return new Date(date.valueOf() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    }

    function dateAsIso(value) {
        if (!value) return '';
        const date = new Date(value);
        return Number.isNaN(date.valueOf()) ? '' : date.toISOString();
    }

    function readLocation() {
        const parameters = new URLSearchParams(location.search);
        const page = Number(parameters.get('page'));
        const count = choose(pageSize, parameters.get('count') ?? parameters.get('entriesPerPage'), defaults.count);
        activeQuery = {
            key: choose(source, parameters.get('key') ?? parameters.get('table'), source.options[0].value),
            search: parameters.get('search') || '',
            level: choose(fields.namedItem('level'), parameters.get('level'), defaults.level),
            startDate: dateAsIso(parameters.get('startDate')),
            endDate: dateAsIso(parameters.get('endDate')),
            sortOn: choose(sort, parameters.get('sortOn'), defaults.sortOn),
            sortBy: parameters.get('sortBy') === 'Asc' ? 'Asc' : defaults.sortBy,
            count,
            page: Number.isSafeInteger(page) && page > 0 && page * Number(count) <= 2147483647 ? page : defaults.page
        };
        textFilters.forEach(name => { fields.namedItem(name).value = activeQuery[name]; });
        startDate.value = dateInputValue(activeQuery.startDate);
        endDate.value = dateInputValue(activeQuery.endDate);
        pageSize.value = activeQuery.count;
        sort.value = activeQuery.sortOn;
        updateDirection();
    }

    function queryParameters(query) {
        return new URLSearchParams(Object.entries(query).filter(([, value]) => value !== ''));
    }

    function saveLocation(query) {
        const parameters = queryParameters(query);
        const url = new URL(location.href);
        url.searchParams.delete('table');
        url.searchParams.delete('entriesPerPage');
        for (const name of Object.keys(defaults)) {
            if (query[name] === defaults[name]) url.searchParams.delete(name);
            else url.searchParams.set(name, parameters.get(name));
        }
        if (url.href !== location.href) history.replaceState(history.state, '', url);
    }

    function updateDirection() {
        const ascending = activeQuery.sortBy === 'Asc';
        direction.textContent = ascending ? '↑' : '↓';
        direction.setAttribute('aria-label', ascending ? '升序，切换为降序' : '降序，切换为升序');
    }

    function renderPagination(page, totalPages, busy = false) {
        first.disabled = previous.disabled = busy || !totalPages || page <= 1;
        next.disabled = last.disabled = busy || page >= totalPages;
        element('page-number').textContent = totalPages ? `${number.format(page)} / ${number.format(totalPages)}` : '—';
    }

    function timeLabel(value) {
        if (!value) return '—';
        const date = new Date(value);
        return Number.isNaN(date.valueOf()) ? value : (showUtc ? utcTime : localTime).format(date);
    }

    function levelBadge(value) {
        const badge = make('span', 'level', levels.get(value) || value || '未知');
        badge.dataset.level = value || '';
        return badge;
    }

    function hasValue(value) {
        return value !== undefined && value !== null && value !== '';
    }

    function renderRow(log) {
        const row = make('tr');
        const time = make('time', 'time', timeLabel(log.timestamp));
        if (log.timestamp) time.dateTime = log.timestamp;
        const message = make('td', 'message');
        message.append(make('span', 'message-text', log.message || '—'));
        if (hasValue(log.exception)) message.append(make('span', 'exception-marker', '含异常'));
        const button = make('button', 'button view-detail', '详情');
        button.type = 'button';
        button.addEventListener('click', () => openDetail(log));
        const timeCell = make('td');
        const levelCell = make('td');
        const actionCell = make('td');
        timeCell.append(time);
        levelCell.append(levelBadge(log.level));
        actionCell.append(button);
        row.append(timeCell, levelCell, message, actionCell);
        return row;
    }

    async function loadLogs() {
        request?.abort();
        const controller = new AbortController();
        request = controller;
        const query = { ...activeQuery };
        table.setAttribute('aria-busy', 'true');
        renderPagination(query.page, pageCount, true);
        resultTotal.textContent = '查询中…';
        resultTotal.hidden = false;
        showState('loading', '正在查询日志…');

        try {
            const data = await getJson('logs', queryParameters(query), controller.signal);
            if (!data || controller.signal.aborted) return;
            const total = data.total;
            pageCount = Math.ceil(total / data.count);
            const page = Math.max(1, pageCount);
            if (query.page > page) {
                changeQuery({ page });
                return;
            }
            rows.replaceChildren(...data.logs.map(renderRow));
            resultTotal.textContent = `共 ${number.format(total)} 条`;
            resultTotal.hidden = false;
            renderPagination(data.currentPage, pageCount);
            showState('empty', data.logs.length ? '' : '没有符合条件的日志。可以调整筛选后重新查询。');
        } catch (error) {
            if (controller.signal.aborted) return;
            rows.replaceChildren();
            resultTotal.hidden = true;
            pageCount = 0;
            renderPagination(query.page, pageCount);
            showState('error', error.message, loadLogs);
        } finally {
            if (request === controller) table.setAttribute('aria-busy', 'false');
        }
    }

    function changeQuery(nextQuery) {
        activeQuery = { ...activeQuery, ...nextQuery };
        table.scrollTop = 0;
        saveLocation(activeQuery);
        loadLogs();
    }

    function section(title, content) {
        const group = make('section', 'detail-section');
        group.append(make('h3', '', title), content);
        detail.append(group);
        return group;
    }

    function formatValue(value) {
        return typeof value === 'string' ? value : JSON.stringify(value, null, 2);
    }

    function fieldList(entries) {
        const list = make('dl', 'detail-fields');
        if (!entries.length) return make('p', '', '空对象');
        for (const [key, value] of entries) {
            const field = make('div', 'detail-field');
            const description = make('dd');
            description.append(make('pre', '', formatValue(value)));
            field.append(make('dt', '', key), description);
            list.append(field);
        }
        return list;
    }

    function showProperties(value) {
        if (!hasValue(value)) return;
        const raw = formatValue(value);
        let structured = value;
        if (typeof value === 'string') {
            try { structured = JSON.parse(value); }
            catch { structured = null; }
        }
        const isObject = structured !== null && typeof structured === 'object';
        const original = make('pre', 'detail-code', raw);
        const group = section('附加属性', isObject ? fieldList(Object.entries(structured)) : original);
        const disclosure = make('details', 'detail-raw');
        if (isObject) {
            disclosure.append(make('summary', '', '查看属性原文'), original);
            group.append(disclosure);
        }
        const actions = make('div', 'detail-raw');
        const copy = make('button', 'button', '复制属性原文');
        const status = make('span', 'copy-status');
        status.setAttribute('role', 'status');
        copy.type = 'button';
        copy.addEventListener('click', async () => {
            try {
                await navigator.clipboard.writeText(raw);
                status.textContent = '已复制';
            } catch {
                disclosure.open = true;
                const range = document.createRange();
                range.selectNodeContents(original);
                const selection = window.getSelection();
                selection.removeAllRanges();
                selection.addRange(range);
                status.textContent = '已选中原文，请手动复制';
            }
        });
        actions.append(copy, status);
        group.append(actions);
    }

    function openDetail(log) {
        detail.replaceChildren();
        detail.scrollTop = 0;
        const metadata = make('div', 'detail-meta');
        metadata.append(levelBadge(log.level), make('span', 'time', timeLabel(log.timestamp)));
        detail.append(metadata);
        section('日志消息', make('p', '', log.message || '—'));
        if (hasValue(log.exception)) section('异常', make('pre', 'detail-code', formatValue(log.exception)));
        showProperties(log.properties);
        const extra = Object.entries(log).filter(([key, value]) => !standardFields.has(key) && hasValue(value));
        if (extra.length) section('其他字段', fieldList(extra));
        dialog.showModal();
        detail.scrollTop = 0;
    }

    async function loadSources() {
        table.setAttribute('aria-busy', 'true');
        showState('loading', '正在加载数据源…');
        try {
            const keys = await getJson('keys');
            if (!keys) return;
            if (!keys.length) {
                source.replaceChildren(new Option('暂无数据源', ''));
                showState('empty', '没有可用的日志数据源。');
                return;
            }
            source.replaceChildren(...keys.map(key => new Option(key, key)));
            source.disabled = sort.disabled = direction.disabled = pageSize.disabled = false;
            refreshInterval.disabled = false;
            element('refresh').disabled = element('apply-filters').disabled = element('reset-filters').disabled = false;
            readLocation();
            changeQuery({});
        } catch (error) {
            source.replaceChildren(new Option('数据源加载失败', ''));
            showState('error', error.message, loadSources);
        } finally {
            if (!request) table.setAttribute('aria-busy', 'false');
        }
    }

    for (const input of [startDate, endDate]) input.addEventListener('input', () => endDate.setCustomValidity(''));
    form.addEventListener('submit', event => {
        event.preventDefault();
        if (startDate.value && endDate.value && endDate.value < startDate.value) {
            endDate.setCustomValidity('结束时间不能早于开始时间。');
            endDate.reportValidity();
            return;
        }
        const values = Object.fromEntries(new FormData(form));
        changeQuery({
            ...values,
            search: values.search.trim(),
            startDate: dateAsIso(values.startDate),
            endDate: dateAsIso(values.endDate),
            page: 1
        });
    });
    element('reset-filters').addEventListener('click', () => {
        endDate.setCustomValidity('');
        const cleared = { search: '', level: '', startDate: '', endDate: '' };
        for (const [name, value] of Object.entries(cleared)) fields.namedItem(name).value = value;
        changeQuery({ ...cleared, key: source.value, page: 1 });
    });
    element('refresh').addEventListener('click', loadLogs);
    refreshInterval.addEventListener('change', () => {
        clearInterval(autoRefresh);
        const seconds = Number(refreshInterval.value);
        if (!seconds) return;
        autoRefresh = setInterval(() => {
            if (!document.hidden && !dialog.open && table.getAttribute('aria-busy') !== 'true') loadLogs();
        }, seconds * 1000);
    });
    timezone.addEventListener('click', () => {
        showUtc = !showUtc;
        timezone.textContent = showUtc ? 'UTC' : '本地';
        timezone.setAttribute('aria-pressed', String(showUtc));
        for (const time of rows.querySelectorAll('time')) time.textContent = timeLabel(time.dateTime);
    });
    dialog.addEventListener('close', () => {
        if (document.activeElement === document.body) element('refresh').focus();
    });
    sort.addEventListener('change', () => changeQuery({ sortOn: sort.value, page: 1 }));
    direction.addEventListener('click', () => {
        changeQuery({ sortBy: activeQuery.sortBy === 'Asc' ? 'Desc' : 'Asc', page: 1 });
        updateDirection();
    });
    pageSize.addEventListener('change', () => changeQuery({ count: pageSize.value, page: 1 }));
    first.addEventListener('click', () => changeQuery({ page: 1 }));
    previous.addEventListener('click', () => changeQuery({ page: activeQuery.page - 1 }));
    next.addEventListener('click', () => changeQuery({ page: activeQuery.page + 1 }));
    last.addEventListener('click', () => changeQuery({ page: pageCount }));
    loadSources();
})();
