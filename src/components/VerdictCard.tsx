import type { VerifyResult } from "@/lib/core";

const TEXT: Record<VerifyResult["verdict"], { icon: string; title: string; cls: string; body: (r: VerifyResult) => string }> = {
  authentic: {
    icon: "✅", cls: "ok", title: "署名が有効です。署名したときから(色調補正の範囲で)変わっていません",
    body: () => "署名の対象になっているブロックはすべて、署名時の内容と一致しました。",
  },
  "signed-edited": {
    icon: "⚠️", cls: "warn", title: "署名は有効ですが、一部のブロックが署名時と違います",
    body: (r) => `赤いブロック(${r.counts.flagged} 個)の内容が、署名された指紋と一致しません。その位置が改変されている疑いがあります。`,
  },
  "sig-invalid": {
    icon: "❌", cls: "bad", title: "署名が一致しません。改変または劣化の可能性があります",
    body: (r) => r.counts.flagged > 0
      ? `署名は確認できませんが、赤いブロック(${r.counts.flagged} 個)は埋め込まれた情報が読めない/内容と一致しない場所です(参考。改変位置の目安)。`
      : "赤いブロックはありませんが、署名の照合に失敗しました。JPEG圧縮や、大きな明るさ変更で白飛び・黒つぶしが増えた場合もこうなります。",
  },
  "unknown-key": {
    icon: "❓", cls: "warn", title: "署名はありますが、署名者の公開鍵が登録されていません",
    body: (r) => `この署名の鍵ID は ${r.keyId} です。信頼できる持ち主の公開鍵をページ下の「鍵の設定」にある「信頼する公開鍵」に登録すると、署名が本物か確かめられます。`,
  },
  unsigned: {
    icon: "➖", cls: "none", title: "署名が見つかりません",
    body: () => "署名が埋め込まれていないか、リサイズ・トリミング・強い圧縮・画面の再撮影などで読めなくなった画像です。署名がないことは「AI生成である」ことを意味しませんし、署名があっても「AI未使用」の証明にはなりません。",
  },
};

export default function VerdictCard({ r }: { r: VerifyResult }) {
  const t = TEXT[r.verdict];
  const pct = r.counts.total ? Math.round((r.counts.unprotected / r.counts.total) * 100) : 0;
  return (
    <div className={`verdict ${t.cls}`} role="status">
      <div className="v-title"><span aria-hidden>{t.icon}</span> {t.title}</div>
      <p>{t.body(r)}</p>
      {r.verdict !== "unsigned" && (
        <dl className="facts">
          {r.keyName && <div><dt>署名者</dt><dd>{r.keyName} <code>{r.keyId}</code></dd></div>}
          {!r.keyName && r.keyId && <div><dt>鍵ID</dt><dd><code>{r.keyId}</code></dd></div>}
          {r.ts && <div><dt>署名時刻(自己申告)</dt><dd>{new Date(r.ts * 1000).toLocaleString("ja-JP")}<span className="muted">署名者の端末の時計。第三者の時刻証明ではありません</span></dd></div>}
          <div><dt>確認したブロック</dt><dd>{r.counts.total - r.counts.unprotected} / {r.counts.total}<span className="muted">{r.B}px 角</span></dd></div>
          {r.counts.unprotected > 0 && <div><dt>保護対象外</dt><dd>{r.counts.unprotected} 個({pct}%)<span className="muted">灰色。白飛び・黒つぶし等で、改変を検出できません</span></dd></div>}
        </dl>
      )}
    </div>
  );
}
