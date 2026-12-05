import {createSessionClient,mountLoginForm} from './session-client.js';
const find=selector=>document.querySelector(selector);
// Remove the retired producer-key value; authentication now lives in HttpOnly cookies.
try{sessionStorage.removeItem('controlToken');}catch{}
mountLoginForm({form:find('#login-form'),username:find('#username'),password:find('#password'),button:find('#login-button'),status:find('#login-status'),client:createSessionClient(),next:new URLSearchParams(location.search).get('next')||'/'});
