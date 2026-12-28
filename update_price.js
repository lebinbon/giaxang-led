// GIÁ XĂNG DẦU LÊN BẢNG LED (sửa 28/12/2026) — Node 20, không cần cài gói nào.
// Trang LED tự hỏi giá thẳng từ Petrolimex 3 phút 1 lần, không cần ai gõ tay. File này chỉ in sẵn giá mới vào trang
// để lúc LED mới bật hoặc chưa hỏi được thì vẫn có giá đúng. Nguồn: bảng giá trên laocai.petrolimex.com.vn; hụt thì lấy webgia.com.
const fs = require('fs');

const HOI = { FilterBy: { And: [{ SystemID: { Equals: '6783dc1271ff449e95b74a9520964169' } }, { RepositoryID: { Equals: 'a95451e23b474fe5886bfb7cf843f53c' } }, { RepositoryEntityID: { Equals: '3801378fe1e045b1afa10de7c5776124' } }, { Status: { Equals: 'Published' } }] }, SortBy: { LastModified: 'Descending' }, Pagination: { TotalRecords: -1, TotalPages: 0, PageSize: 0, PageNumber: 0 } };
const PLX = 'https://portals.petrolimex.com.vn/~apis/portals/cms.item/search?x-request=' + Buffer.from(JSON.stringify(HOI)).toString('base64url');
const WEB = 'https://webgia.com/gia-xang-dau/petrolimex/';

// Mỗi bảng LED lấy vùng nào, xăng loại nào: V1 vùng 1, V3 Lào Cai vùng 2. V2 có cơ chế giá riêng nên file này không đụng tới.
const BANG = {
    v1: { vung: 1, hang: ['Xăng E10 RON 95-III', 'DO 0,001S-V', 'DO 0,05S-II'] },
    v3: { vung: 2, hang: ['Xăng E10 RON 95-III', 'DO 0,001S-V', 'DO 0,05S-II'] }
};
const viet = (n) => String(n).replace(/(\d+)(\d{3})$/, '$1.$2');   // 25570 -> 25.570
const nhan = (t) => t.replace(/^DO /, 'DẦU DO ').toUpperCase();

// ----- Phần này chạy cả ở đây lẫn trong trang LED nên viết kiểu cũ cho đầu LED đời cũ -----
/** Dữ liệu Petrolimex -> { gia: [giá từng mặt hàng], ap: mốc áp dụng }; thiếu hàng hoặc giá vô lý thì null */
function docPlx(j, vung, hang) {
    var ds = (j && j.Objects) || [], gia = [], luc = 0, i, k, o, a, b, d, p;
    for (i = 0; i < hang.length; i++) {
        for (k = 0, o = null; k < ds.length; k++) if (String(ds[k].Title).replace(/\s+/g, ' ').replace(/^\s|\s$/g, '') === hang[i]) o = ds[k];
        if (!o) return null;
        a = Number(o.Zone1Price); b = Number(o.Zone2Price); if (!(a >= 8000 && a <= 60000 && b >= a && b <= a * 1.1)) return null;
        gia.push(vung === 2 ? b : a);
    }
    for (k = 0; k < ds.length; k++) luc = Math.max(luc, Date.parse(ds[k].LastModified) || 0);
    if (!luc) return null;
    // Petrolimex nhập giá mới trước giờ áp dụng vài phút (24/12: nhập 14:54-14:57, áp dụng 15:00). Tính giờ áp dụng như trang của họ,
    // và chờ 6 phút sau lần sửa cuối để không lấy phải bảng đang nhập dở
    d = new Date(luc); p = d.getUTCMinutes(); d.setUTCSeconds(0, 0); d.setUTCMinutes(p > 50 ? 60 : Math.floor(p / 15) * 15);
    return { gia: gia, ap: Math.max(d.getTime(), luc + 360000), luc: luc };
}
function chayLed(PLX, vung, hang, docPlx) {
    var thay = {}, o = document.querySelectorAll('.v');
    function hien(gia) { for (var i = 0; i < o.length; i++) o[i].innerHTML = String(gia[i]).replace(/(\d+)(\d{3})$/, '$1.$2'); }
    function hoi() {
        try {
            var x = new XMLHttpRequest(); x.open('GET', PLX, true); x.timeout = 20000;
            x.onload = function () {
                try {
                    if (x.status !== 200) return; var r = docPlx(JSON.parse(x.responseText), vung, hang), nay = new Date().getTime(); if (!r) return;
                    if (!thay[r.luc]) thay[r.luc] = nay;
                    // tới giờ áp dụng thì đổi; đồng hồ đầu LED chạy sai thì cùng lắm 20 phút sau khi thấy giá mới cũng đổi
                    if (nay >= r.ap || nay < r.luc - 864e5 || nay - thay[r.luc] > 12e5) hien(r.gia);
                } catch (e) { }
            };
            x.send();
        } catch (e) { }   // mất mạng: giữ nguyên giá đang hiện
    }
    hoi(); setInterval(hoi, 180000);
}
// ----- Hết phần dùng chung -----

/** Bảng giá webgia -> cùng dạng với Petrolimex. webgia ghi "mức 5" thay cho "-V" */
function docWeb(html, nay) {
    const LM = { 5: 'V', 3: 'III', 2: 'II' }, Objects = [];
    for (const [, tr] of html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)) {
        const c = [...tr.matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/gi)].map(x => x[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim());
        if (c.length === 3 && /^\d{2}\.\d{3}$/.test(c[1])) Objects.push({ Title: c[0].normalize('NFC').replace(/^Dầu DO/, 'DO').replace(/ mức (\d)$/i, (_, n) => '-' + LM[n]), Zone1Price: +c[1].replace('.', ''), Zone2Price: +c[2].replace('.', ''), LastModified: new Date(nay - 36e5).toISOString() });
    }
    return { Objects };
}

const CSS =   // hai bảng LED cùng kích cỡ
    `font-size: 21px;
                    font-weight: bold; overflow: hidden;
                    display: flex; align-items: center; justify-content: center;
                    height: 100vh; text-shadow: 1px 1px 2px #000;
                }
                .container { display: flex; flex-direction: row; align-items: center; white-space: nowrap; gap: 7px; }
                .l { color: #FFFFFF; }
                .v { color: #00FF00; margin-left: 4px; }
                .s { color: #FFFFFF; opacity: 0.6; }
                @media (max-width: 700px) {
                    body { font-size: 13px; }
                    .container { gap: 5px; }
                    .s { margin: 0 2px; }
                }`;
function ve(v, gia) {
    const { vung, hang } = BANG[v];
    return `<!DOCTYPE html><html><head><meta charset='utf-8'><style>
                body {
                    margin: 0; background: transparent; color: #FFD700;
                    font-family: "Arial Narrow", Arial, sans-serif;
                    ${CSS}
            </style></head>
            <body>
                <div class="container">
                    <span class="l">GIÁ BÁN LẺ (Đ/L):</span>
${hang.map((t, i) => `                    <span>${nhan(t)}:<span class="v">${viet(gia[i])}</span></span>`).join('\n                    <span class="s">|</span>\n')}
                </div>
                <script>
${docPlx}
${chayLed}
chayLed(${JSON.stringify(PLX)}, ${vung}, ${JSON.stringify(hang)}, docPlx);
                </script>
            </body></html>
`;
}

async function tai(url, kieu) {
    for (let lan = 1; ; lan++) {
        try { const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error('HTTP ' + r.status); return await r[kieu](); }
        catch (e) { if (lan >= 3) throw e; await new Promise(x => setTimeout(x, 3000 * lan)); }
    }
}
async function main() {
    const nay = Date.now(), doc = (j) => { const r = {}; for (const [v, b] of Object.entries(BANG)) { r[v] = docPlx(j, b.vung, b.hang); if (!r[v]) throw new Error('thiếu mặt hàng hoặc giá vô lý'); } return r; };
    let r = null, nguon = '';
    try { r = doc(await tai(PLX, 'json')); nguon = 'Petrolimex'; } catch (e) { console.log('⚠️ Petrolimex:', e.message); }
    if (!r) { r = doc(docWeb(await tai(WEB, 'text'), nay)); nguon = 'webgia'; }   // cả hai đều hụt thì dừng, giữ nguyên trang cũ, GitHub gửi email báo lỗi
    if (nay < r.v1.ap) { console.log('Giá mới chưa tới giờ áp dụng, lần chạy sau sẽ lấy'); return; }
    const gia = Object.fromEntries(Object.entries(r).map(([v, x]) => [v, x.gia]));
    for (const v of Object.keys(BANG)) { fs.writeFileSync(`giaxang_${v}.html`, ve(v, gia[v])); console.log(`🚀 ${v} (${nguon}): ${gia[v].map(viet).join(' | ')}`); }
    // ghi ngày để mỗi ngày kho có 1 lần cập nhật: 60 ngày không có gì mới thì GitHub tự tắt lịch chạy
    fs.writeFileSync('price.json', JSON.stringify({ ngay: new Date(nay + 7 * 36e5).toISOString().slice(0, 10), nguon, gia }, null, 2) + '\n');
}
if (require.main === module) main().catch(e => { console.error('❌', e.message); process.exitCode = 1; });
module.exports = { docPlx, docWeb, ve, BANG };
