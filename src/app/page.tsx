"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import EmbedPanel from "@/components/EmbedPanel";
import KeysPanel from "@/components/KeysPanel";
import VerifyPanel from "@/components/VerifyPanel";
import { fromB64url, type RGBA, type TrustedKey } from "@/lib/core";
import { createKey, ensureDefaultKey, deleteKey, listKeys, loadTrusted, saveTrusted, toTrustedKeys, type StoredKey, type TrustedEntry } from "@/lib/keys";

export default function Page() {
  const [keys, setKeys] = useState<StoredKey[]>([]);
  const [trustedList, setTrustedList] = useState<TrustedEntry[]>([]);
  const [incoming, setIncoming] = useState<{ img: RGBA; name: string; seq: number } | null>(null);
  const [ready, setReady] = useState(false);
  const [secure, setSecure] = useState(true);

  useEffect(() => {
    setSecure(typeof crypto !== "undefined" && !!crypto.subtle);
    setTrustedList(loadTrusted());
    ensureDefaultKey().then((k) => { setKeys(k); setReady(true); }).catch(() => setReady(true));
  }, []);

  const trusted = useMemo<TrustedKey[]>(
    () => [...keys.map((k) => ({ name: `${k.name}(自分の鍵)`, raw: k.rawPub })), ...toTrustedKeys(trustedList)],
    [keys, trustedList],
  );

  const onCreate = useCallback(async (name: string) => { await createKey(name); setKeys(await listKeys()); }, []);
  const onDelete = useCallback(async (id: string) => { await deleteKey(id); setKeys(await listKeys()); }, []);
  const onAdd = useCallback((name: string, pub: string) => {
    setTrustedList((l) => { const n = [...l.filter((t) => t.pub !== pub), { name, pub }]; saveTrusted(n); return n; });
  }, []);
  const onRemove = useCallback((pub: string) => {
    setTrustedList((l) => { const n = l.filter((t) => t.pub !== pub); saveTrusted(n); return n; });
  }, []);

  return (
    <main>
      <header>
        <h1>写真の署名ツール</h1>
        <p className="lead">
          撮影した写真に<b>公開鍵署名</b>を、人の目に見えないノイズとして埋め込みます。受け取った人は公開鍵で、
          その写真が<b>署名したときから変わっていないか</b>を確かめられます。色調補正は許し、部分的な改変は位置まで示します。
        </p>
        <p className="notice">
          これは研究用のプロトタイプです。「AI未使用」を証明するものではなく、確かめられるのは「この鍵の持ち主が署名した画像から、(色調補正を除いて)変わっていないか」だけです。
          画像はすべてこのブラウザの中で処理され、どこにも送信されません。
        </p>
        {!secure && <p className="err" role="alert">このページは https または localhost で開いてください(暗号機能が使えません)。</p>}
      </header>

      <section aria-labelledby="h2"><h2 id="h2"><span className="n">①</span>署名して埋め込む(撮影する側)</h2>
        <EmbedPanel keys={keys} onSendToVerify={(img, name) => { setIncoming({ img, name, seq: Date.now() }); document.getElementById("h3")?.scrollIntoView({ behavior: "smooth" }); }} />
      </section>

      <section aria-labelledby="h3"><h2 id="h3"><span className="n">②</span>検証する(受け取る側)</h2>
        <VerifyPanel trusted={trusted} incoming={incoming} />
      </section>

      <details className="keys-details" id="keys">
        <summary>鍵の設定(ふだんは触らなくてOK)</summary>
        <p className="muted">
          鍵はこのブラウザで自動的に作られ、署名に自動で使われます。他の人に検証してもらいたいときは「公開鍵をコピー」して渡し、
          他の人の写真を検証したいときは、その人の公開鍵を登録します。
        </p>
        {ready && <KeysPanel keys={keys} trusted={trustedList} onCreate={onCreate} onDelete={onDelete} onAddTrusted={onAdd} onRemoveTrusted={onRemove} />}
      </details>

      <section aria-labelledby="h4">
        <h2 id="h4">しくみと限界</h2>
        <div className="card prose">
          <h3>しくみ</h3>
          <ol>
            <li>画像を 32px 角のブロックに分け、ブロックごとの<b>指紋</b>(4×4 に分けた各区画の明るさが平均より明るいか、の16bit)を作ります。</li>
            <li>全ブロックの指紋と画像サイズ・時刻から作ったメッセージに、<b>秘密鍵で署名</b>(ECDSA P-256)します。</li>
            <li>各ブロックに、そのブロックの指紋(誤り訂正つき)と、署名の一部(全ブロックで繰り返し)を、<b>直交するノイズパターン</b>として足します。</li>
            <li>検証では、ノイズから指紋と署名を読み出し、<b>公開鍵で署名を確認</b>します。さらに、いまの画像から作り直した指紋と読み出した指紋を比べ、合わないブロックを改変の疑いとして示します。</li>
          </ol>
          <p>ノイズのパターンは公開されています。鍵を知らなくても読め、知っていても、署名は秘密鍵がないと作れません。パターンを知る人が改変後の画像に別の署名を埋め込み直しても、それは<b>別の鍵の署名</b>になり、あなたが信頼する鍵では検証が通りません。</p>
          <h3>限界(重要)</h3>
          <ul>
            <li><b>AI未使用の証明ではありません。</b>証明できるのは、署名した鍵の持ち主が、その画像に署名したこと。署名前にAIで作られた画像でも、署名はできます。本物の用途ではカメラ内のセキュアエレメントで署名する必要があります。</li>
            <li>指紋は粗い(1ブロック16bit)ので、<b>全体の明るさの配置を保ったままの改変</b>(小さな物の消去、img2img の弱い再描画など)は検出できないことがあります。ブロックの4分の1に満たない改変も拾いにくいです。</li>
            <li>白飛び・黒つぶしの部分(灰色)はノイズを載せられないため<b>保護されません</b>。そこは自由に書き換えられます。</li>
            <li>リサイズ・トリミング・回転をすると格子がずれ、署名は読めなくなります。JPEG は品質85程度までは読めますが、それ以下や SNS の再圧縮では読めなくなることがあります。</li>
            <li>画面に映して撮り直した画像には効きません。署名時刻は署名者の端末の時計で、第三者の証明ではありません。</li>
            <li>色調補正への耐性は、白飛び・黒つぶしにならない範囲(明るさ±30、コントラスト×1.2 程度)です。</li>
          </ul>
        </div>
      </section>
      <footer className="muted">実装: Next.js(静的書き出し)/ WebCrypto / Web Worker。仕様と測定結果はリポジトリの README を参照。</footer>
    </main>
  );
}
