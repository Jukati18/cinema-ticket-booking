export default function Pagination({meta,onPage}){
 if(!meta||meta.totalPages<2)return null;
 return <nav className="catalog-pagination" aria-label="Phân trang"><button disabled={meta.page<=1} onClick={()=>onPage(meta.page-1)}>Trang trước</button><span role="status">Trang {meta.page} / {meta.totalPages} - {meta.totalItems} kết quả</span><button disabled={meta.page>=meta.totalPages} onClick={()=>onPage(meta.page+1)}>Trang sau</button></nav>;
}
