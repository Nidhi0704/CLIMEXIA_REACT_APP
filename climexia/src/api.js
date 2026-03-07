const BASE = process.env.REACT_APP_API_URL || "http://localhost:5000/api";

export const getToken = () => localStorage.getItem("clx_token");
export const setToken = (t) => localStorage.setItem("clx_token", t);
export const clearToken = () => localStorage.removeItem("clx_token");

const headers = () => ({
  "Content-Type": "application/json",
  ...(getToken() && { Authorization: `Bearer ${getToken()}` }),
});

const req = async (method, path, body = null) => {
  const opts = { method, headers: headers(), credentials: "include" };
  if (body) opts.body = JSON.stringify(body);
  const res = await fetch(`${BASE}${path}`, opts);
  const data = await res.json();
  if (!data.success) throw new Error(data.message || "Request failed");
  return data;
};

export const api = {
  auth: {
    register: (d) => req("POST", "/auth/register", d),
    login: async (phone, password) => {
      const data = await req("POST", "/auth/login", { phone, password });
      if (data.data?.accessToken) setToken(data.data.accessToken);
      return data;
    },
    logout: () => { clearToken(); return req("POST", "/auth/logout"); },
    getMe: () => req("GET", "/auth/me"),
    updateProfile: (d) => req("PUT", "/auth/profile", d),
    addAddress: (d) => req("POST", "/auth/address", d),
    sendOtp: (phone) => req("POST", "/auth/send-otp", { phone }),
    verifyOtp: (phone, otp) => req("POST", "/auth/verify-otp", { phone, otp }),
  },
  services: {
    list: (p = {}) => req("GET", `/services?${new URLSearchParams(p)}`),
    get: (id) => req("GET", `/services/${id}`),
  },
  products: {
    list: (p = {}) => req("GET", `/products?${new URLSearchParams(p)}`),
    get: (id) => req("GET", `/products/${id}`),
  },
  parts: {
    list: (p = {}) => req("GET", `/parts?${new URLSearchParams(p)}`),
    get: (id) => req("GET", `/parts/${id}`),
  },
  bookings: {
    create: (d) => req("POST", "/bookings", d),
    myList: (p = {}) => req("GET", `/bookings/my?${new URLSearchParams(p)}`),
    get: (id) => req("GET", `/bookings/${id}`),
    cancel: (id, reason) => req("PUT", `/bookings/${id}/cancel`, { reason }),
    review: (id, rating, comment) => req("POST", `/bookings/${id}/review`, { rating, comment }),
  },
  amc: {
    create: (d) => req("POST", "/amc", d),
    myList: (p = {}) => req("GET", `/amc/my?${new URLSearchParams(p)}`),
  },
  orders: {
    create: (d) => req("POST", "/orders", d),
    myList: (p = {}) => req("GET", `/orders/my?${new URLSearchParams(p)}`),
  },
  support: {
    createTicket: (d) => req("POST", "/support/tickets", d),
    myTickets: () => req("GET", "/support/tickets/my"),
    reply: (id, message) => req("POST", `/support/tickets/${id}/reply`, { message }),
  },
  notifications: {
    list: () => req("GET", "/notifications"),
    markRead: (id) => req("PUT", `/notifications/${id}/read`),
  },
};
```

Also create a `.env` file in your React project **root folder** (same level as `package.json`):
```
REACT_APP_API_URL=http://localhost:5000/api