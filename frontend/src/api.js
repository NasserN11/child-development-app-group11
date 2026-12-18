import { logout } from './auth';

export async function apiFetch(path, options = {}) {
    const token = localStorage.getItem('token');

    const isFormData = options.body instanceof FormData;

    const res = await fetch(path, {
        ...options,
        headers: {
            ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
            ...options.headers,
        }
    });

    const data = await res.json().catch(() => null);

    if (res.status === 401 && token && !path.startsWith('/api/auth/')) {
        logout();
        window.location.href = '/login';
        throw new Error('Session expired. Please sign in again.');
    }

    if (!res.ok) {
        throw new Error(data?.error || `Request failed (${res.status})`);
    }

    return data;
}

export async function apiFetchBlob(path) {
    const token = localStorage.getItem('token');

    const res = await fetch(path, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
    });

    if (res.status === 401 && token) {
        logout();
        window.location.href = '/login';
        throw new Error('Session expired. Please sign in again.');
    }

    if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error || `Request failed (${res.status})`);
    }

    return res.blob();
}