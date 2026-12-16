import { errorText, fieldErrorText } from './api-errors';
export class ApiError extends Error {
 constructor(code, developerMessage, fieldErrors = {}, metadata = {}) {
  super(errorText({code})); this.code=code; this.developerMessage=developerMessage; this.fieldErrors=fieldErrors; Object.assign(this,metadata);
 }
}
export function responseError(body,response) {
 const error=body?.error||{}; const details=Array.isArray(error.details)?error.details:[];
 const fields=Object.fromEntries(details.filter(d=>/^contact\.(fullName|email|phone)$/.test(d.field)).map(d=>[d.field.slice(8),fieldErrorText(d)]));
 return new ApiError(error.code||'HTTP_ERROR',error.message,fields,{status:response.status,details,requestId:error.requestId||response.headers.get('X-Request-Id'),retryAfter:response.headers.get('Retry-After')});
}
export function createRequester(transport=(...args)=>fetch(...args),baseUrl=import.meta.env.VITE_API_URL||'http://localhost:3001',prefix='/api/v1') {
 const base=baseUrl.replace(/\/$/,'').replace(/\/api\/v1$/,'')+prefix;
 return async function request(path,{signal,...options}={}) {
  const controller=new AbortController(); const timeout=setTimeout(()=>controller.abort(),12000);
  try {
   const headers = { ...(options.body != null ? { 'Content-Type': 'application/json' } : {}), ...options.headers };
   const response=await transport(`${base}${path}`,{...options,signal:signal?AbortSignal.any([signal,controller.signal]):controller.signal,headers});
   if(response.status===204&&response.ok)return null;
   const body=await response.json().catch(()=>null);
   if(!response.ok)throw responseError(body,response);
   if(!body||!Object.hasOwn(body,'data'))throw new ApiError('INVALID_RESPONSE');
   return body;
  } catch(error) {
   if(signal?.aborted)throw error;
   if(error instanceof ApiError)throw error;
   throw new ApiError(controller.signal.aborted?'REQUEST_TIMEOUT':'NETWORK_ERROR');
  } finally {clearTimeout(timeout);}
 };
}
export const request=createRequester();
