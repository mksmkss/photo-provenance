"use client";
import { useState } from "react";
import { hex, keyIdOf } from "@/lib/core";
import { publicKeyString, parsePublicKey, type StoredKey, type TrustedEntry } from "@/lib/keys";
import { download } from "@/lib/imageio";

interface Props {
  keys: StoredKey[];
  trusted: TrustedEntry[];
  onCreate(name: string): Promise<void>;
  onDelete(id: string): Promise<void>;
  onAddTrusted(name: string, pub: string): void;
  onRemoveTrusted(pub: string): void;
}

export default function KeysPanel({ keys, trusted, onCreate, onDelete, onAddTrusted, onRemoveTrusted }: Props) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [pubText, setPubText] = useState("");
  const [pubName, setPubName] = useState("");
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState("");

  const copy = async (s: string, id: string) => {
    await navigator.clipboard.writeText(s);
    setCopied(id);
    setTimeout(() => setCopied(""), 1500);
  };

  const addTrusted = async () => {
    setErr("");
    try {
      const raw = await parsePublicKey(pubText);
      const id = hex(await keyIdOf(raw));
      onAddTrusted(pubName.trim() || `公開鍵 ${id}`, publicKeyString({ rawPub: raw }));
      setPubText(""); setPubName("");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "公開鍵を読み取れませんでした");
    }
  };

  return (
    <div className="grid2">
      <div className="card">
        <h3>あなたの鍵(署名する側)</h3>
        <p className="muted">
          秘密鍵はこのブラウザの中だけに保存され、書き出せません(ECDSA P-256)。ブラウザのデータを消すと秘密鍵も失われます。
          他の人に検証してもらうには、<b>公開鍵</b>を渡します。
        </p>
        <div className="row">
          <input type="text" placeholder="鍵の名前(例: 私のカメラ)" value={name} onChange={(e) => setName(e.target.value)} aria-label="鍵の名前" />
          <button type="button" className="primary" disabled={busy} onClick={async () => { setBusy(true); try { await onCreate(name); setName(""); } finally { setBusy(false); } }}>
            鍵を作る
          </button>
        </div>
        {keys.length === 0 && <p className="muted">まだ鍵がありません。まず「鍵を作る」を押してください。</p>}
        <ul className="list">
          {keys.map((k) => (
            <li key={k.id}>
              <div className="li-head"><b>{k.name}</b> <code>ID {k.id}</code></div>
              <div className="pubkey"><code>{publicKeyString(k)}</code></div>
              <div className="row">
                <button type="button" onClick={() => copy(publicKeyString(k), k.id)}>{copied === k.id ? "コピーしました" : "公開鍵をコピー"}</button>
                <button type="button" onClick={() => download(new Blob([publicKeyString(k) + "\n"], { type: "text/plain" }), `${k.name}-${k.id}.pub.txt`)}>ファイルに保存</button>
                <button type="button" className="danger" onClick={() => { if (confirm(`鍵「${k.name}」を削除します。この鍵で署名した画像は、あなたが再署名できなくなります。`)) onDelete(k.id); }}>削除</button>
              </div>
            </li>
          ))}
        </ul>
      </div>

      <div className="card">
        <h3>信頼する公開鍵(検証する側)</h3>
        <p className="muted">
          「この鍵の持ち主が撮った画像なら信頼する」という鍵を登録します。<b>誰の鍵を信頼するかは検証する人が決める</b>ので、
          見知らぬ鍵で署名された画像は「未登録の鍵」と表示されます。自分の鍵は自動で信頼されます。
        </p>
        <input type="text" placeholder="名前(例: 山田さんのカメラ)" value={pubName} onChange={(e) => setPubName(e.target.value)} aria-label="公開鍵の持ち主の名前" />
        <textarea placeholder="公開鍵(87文字ほどの文字列)を貼り付け" value={pubText} onChange={(e) => setPubText(e.target.value)} rows={3} aria-label="公開鍵" />
        <div className="row"><button type="button" onClick={addTrusted} disabled={!pubText.trim()}>登録する</button></div>
        {err && <p className="err" role="alert">{err}</p>}
        <ul className="list">
          {keys.map((k) => (
            <li key={`own-${k.id}`}>
              <div className="li-head"><b>{k.name}(自分の鍵)</b> <span className="muted">最初から信頼</span></div>
              <div className="pubkey"><code>{publicKeyString(k)}</code></div>
            </li>
          ))}
          {trusted.map((t) => (
            <li key={t.pub}>
              <div className="li-head"><b>{t.name}</b></div>
              <div className="pubkey"><code>{t.pub}</code></div>
              <button type="button" className="danger" onClick={() => onRemoveTrusted(t.pub)}>登録を外す</button>
            </li>
          ))}
          {trusted.length === 0 && <li className="muted">他人の鍵はまだ登録されていません。</li>}
        </ul>
      </div>
    </div>
  );
}
