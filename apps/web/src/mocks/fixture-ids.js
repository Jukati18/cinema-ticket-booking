const reverse=new Map();
// Deterministic fixture UUIDs, not a credential hash or production ID generator.
export function fixtureId(value){
 if(value==null)return null;
 if(/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(value))return value;
 let hex='';for(let seed=0;seed<4;seed++){let h=2166136261+seed;for(const c of String(value)){h^=c.charCodeAt(0);h=Math.imul(h,16777619);}hex+=(h>>>0).toString(16).padStart(8,'0');}
 const id=`${hex.slice(0,8)}-${hex.slice(8,12)}-4${hex.slice(13,16)}-a${hex.slice(17,20)}-${hex.slice(20)}`;reverse.set(id,value);return id;
}
export const fixtureLabel=id=>reverse.get(id)||id;
