const storageKey = 'cinevibe.guest-hold.';
function storedToken(id) {
 try { return sessionStorage.getItem(storageKey + id) || undefined; } catch { return undefined; }
}
function saveToken(id, token) {
 try {
  if (token) sessionStorage.setItem(storageKey + id, token);
  else {
   sessionStorage.removeItem(storageKey + id);
   sessionStorage.removeItem(`${storageKey}${id}.selection`);
   sessionStorage.removeItem(`${storageKey}${id}.booking-key`);
  }
 } catch { /* In-memory booking still works without storage. */ }
}
const tokens=new Map(),holds=new Map(),drafts=new Map(),paymentKeys=new Map(),bookingKeys=new Map(),parents=new Map();
function saveSelection(hold) {
 try { sessionStorage.setItem(`${storageKey}${hold.id}.selection`,JSON.stringify({comboItems:hold.comboItems,promoCode:hold.promoCode})); } catch { /* Selection remains in memory. */ }
}
export const bookingSession={
 bookingKey(id){
  const generated=crypto.randomUUID();
  try {
   const key=`${storageKey}${id}.booking-key`;
   const existing=sessionStorage.getItem(key);
   if(existing)return existing;
   sessionStorage.setItem(key,generated);
  } catch { /* Fall back to a key for this tab's in-memory session. */ }
  if(!bookingKeys.has(id))bookingKeys.set(id,generated);
  return bookingKeys.get(id);
 },
 selection(id){try{return JSON.parse(sessionStorage.getItem(`${storageKey}${id}.selection`))||{};}catch{return {};}},
 rememberHold(hold,token){tokens.set(hold.id,token);saveToken(hold.id,token);holds.set(hold.id,hold);},
 hold(id){return holds.get(id);},saveHold(hold){holds.set(hold.id,hold);saveSelection(hold);},token(id){return tokens.get(id)||storedToken(id);},
 linkBooking(holdId,bookingId,{persist=false}={}){
  const token=this.token(holdId);
  tokens.set(bookingId,token);
  if(persist&&token)saveToken(bookingId,token);
  parents.set(bookingId,holdId);
 },
 draft(id,value){if(value!==undefined)drafts.set(id,value);return drafts.get(id);},
 paymentKey(id){if(!paymentKeys.has(id))paymentKeys.set(id,crypto.randomUUID());return paymentKeys.get(id);},
 retryPayment(id){paymentKeys.delete(id);},forget(id){const parent=parents.get(id);if(parent){saveToken(parent);tokens.delete(parent);holds.delete(parent);parents.delete(id);}saveToken(id);tokens.delete(id);holds.delete(id);paymentKeys.delete(id);bookingKeys.delete(id);},
 clear(){tokens.clear();holds.clear();drafts.clear();paymentKeys.clear();bookingKeys.clear();parents.clear();},
};
