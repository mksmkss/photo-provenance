import numpy as np
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import FancyBboxPatch, Rectangle, FancyArrowPatch
from matplotlib import font_manager as fm
from scipy.ndimage import gaussian_filter

for p in ["/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
          "/usr/share/fonts/opentype/noto/NotoSansCJK-Medium.ttc"]:
    fm.fontManager.addfont(p)
plt.rcParams["font.family"] = "Noto Sans CJK JP"
plt.rcParams["axes.unicode_minus"] = False

NAVY = "#1f3a5f"; TEAL = "#2a9d8f"; RED = "#e76f51"; GRAY = "#6c757d"
LIGHT = "#eef2f7"; LTEAL = "#dff3f0"; LRED = "#fbe3dc"; YEL = "#fff3cd"
OUT = "../figs/"
DPI = 200


def canvas(w, h):
    fig, ax = plt.subplots(figsize=(w, h))
    ax.set_xlim(0, w * 10); ax.set_ylim(0, h * 10)
    ax.axis("off")
    return fig, ax


def box(ax, x, y, w, h, text, fc=LIGHT, ec=NAVY, fs=9, tc="black", lw=1.2, bold=False):
    ax.add_patch(FancyBboxPatch((x, y), w, h, boxstyle="round,pad=0.4,rounding_size=1.5",
                                fc=fc, ec=ec, lw=lw))
    ax.text(x + w / 2, y + h / 2, text, ha="center", va="center", fontsize=fs, color=tc,
            fontweight="bold" if bold else "normal", linespacing=1.4)


def arrow(ax, x1, y1, x2, y2, text=None, color=NAVY, fs=8, dy=2.2, ls="-"):
    ax.add_patch(FancyArrowPatch((x1, y1), (x2, y2), arrowstyle="-|>", mutation_scale=12,
                                 color=color, lw=1.4, linestyle=ls))
    if text:
        ax.text((x1 + x2) / 2, (y1 + y2) / 2 + dy, text, ha="center", va="bottom",
                fontsize=fs, color=color)


def save(fig, name):
    fig.savefig(OUT + name, dpi=DPI, bbox_inches="tight", facecolor="white")
    plt.close(fig)


# ---------- 擬似写真 ----------
def fake_photo(h=240, w=320, seed=1):
    rng = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:h, 0:w]
    sky = np.stack([0.45 + 0.35 * yy / h, 0.65 + 0.2 * yy / h, 0.95 - 0.1 * yy / h], -1)
    img = sky.copy()
    horizon = int(h * 0.62)
    ground = np.stack([0.25 + 0.0 * xx, 0.45 + 0.1 * (yy - horizon) / h, 0.22 + 0 * xx], -1)
    img[horizon:] = ground[horizon:]
    # 山
    ridge = (h * 0.5 + 18 * np.sin(xx / 28.0) + 10 * np.sin(xx / 11.0)).astype(int)
    mask = yy > ridge
    mask &= yy < horizon + 6
    img[mask] = np.array([0.35, 0.40, 0.48])
    # 太陽
    d = np.hypot(xx - w * 0.78, yy - h * 0.22)
    img = np.where((d < 18)[..., None], np.array([1.0, 0.93, 0.7]), img)
    # 木
    for cx, cy, r in [(70, 150, 22), (110, 158, 18), (250, 160, 20)]:
        dd = np.hypot(xx - cx, yy - cy)
        img = np.where((dd < r)[..., None], np.array([0.12, 0.33, 0.16]), img)
        img[cy + r - 2: cy + r + 22, cx - 3: cx + 3] = np.array([0.30, 0.2, 0.1])
    img = gaussian_filter(img, sigma=(1.0, 1.0, 0))
    img += rng.normal(0, 0.008, img.shape)
    return np.clip(img, 0, 1)


PHOTO = fake_photo()

# ---------- fig1: 全体像 ----------
def fig_overview():
    fig, ax = canvas(7.2, 2.6)
    box(ax, 1, 8, 20, 12, "①撮影\nカメラ内で署名\n+ ノイズに埋め込み", LTEAL, TEAL, 9, bold=True)
    box(ax, 27, 8, 20, 12, "②流通\nSNS・再圧縮・\nリサイズ", LIGHT, GRAY, 9)
    box(ax, 53, 8, 20, 12, "③編集\n色調補正は許可\n部分改変は検出", YEL, "#c9a227", 9)
    arrow(ax, 22, 14, 26, 14)
    arrow(ax, 48, 14, 52, 14)
    ax.text(37, 3, "④検証:ノイズから署名を読み出し、内蔵の公開鍵で確認 → 画像の指紋と照合 → 「撮影後に不変」を確認",
            fontsize=8.6, ha="center", color=NAVY)
    ax.set_xlim(0, 74); ax.set_ylim(0.5, 21.5)
    save(fig, "fig1_overview.png")


# ---------- fig2: 分類器 ----------
def fig_classifier():
    fig, ax = canvas(7.2, 2.3)
    ax.imshow(PHOTO, extent=(1, 18, 4, 17), aspect="auto", zorder=1)
    ax.set_xlim(0, 72); ax.set_ylim(-5, 23)
    ax.text(9.5, 2.5, "入力:画像\n(画素=数値の並び)", ha="center", va="top", fontsize=8.5)
    arrow(ax, 19, 10.5, 27, 10.5)
    box(ax, 28, 4, 20, 13, "分類器 f\n(重みという\nつまみが数百万個)", LIGHT, NAVY, 9)
    arrow(ax, 49, 10.5, 57, 10.5)
    box(ax, 58, 6, 13, 9, "出力\n「風景 97%」", LTEAL, TEAL, 9)
    ax.text(38, 2.5, "学習=出力が正解に近づくよう、\n重みを少しずつ動かす(勾配降下)", ha="center", va="top", fontsize=8.5, color=NAVY)
    save(fig, "fig2_classifier.png")


# ---------- fig3: 敵対的サンプル ----------
def fig_adversarial():
    rng = np.random.default_rng(3)
    eps = 2 / 255
    noise = eps * np.sign(rng.normal(size=PHOTO.shape))
    adv = np.clip(PHOTO + noise, 0, 1)
    amp = np.clip(noise * 60 + 0.5, 0, 1)
    fig, axs = plt.subplots(1, 3, figsize=(7.4, 3.1))
    for a, im, t in zip(axs, [PHOTO, amp, adv],
                        ["元の画像\n分類器:「風景」97%", "足したノイズ(見やすいよう60倍に拡大)\n各画素 ±2/255",
                         "ノイズ入り画像(見た目は同じ)\n分類器:「ヨット」91%"]):
        a.imshow(im); a.axis("off"); a.set_title(t, fontsize=8.5, pad=6)
    plt.subplots_adjust(left=0.01, right=0.99, top=0.84, bottom=0.08, wspace=0.28)
    p = [a.get_position() for a in axs]
    ymid = (p[0].y0 + p[0].y1) / 2
    fig.text((p[0].x1 + p[1].x0) / 2, ymid, "+", fontsize=24, ha="center", va="center", color=NAVY)
    fig.text((p[1].x1 + p[2].x0) / 2, ymid, "=", fontsize=24, ha="center", va="center", color=NAVY)
    fig.text(0.5, 0.01, "※概念図です。ノイズは乱数による見本で、判定結果の数値も例示です(実際の分類器の出力ではありません)",
             fontsize=7.5, ha="center", color=GRAY)
    save(fig, "fig3_adversarial.png")


# ---------- fig4: GAN vs 敵対的サンプル ----------
def fig_gan_vs_adv():
    fig, ax = canvas(7.4, 3.4)
    ax.set_xlim(0, 74); ax.set_ylim(0, 34)
    # 左:GAN
    ax.add_patch(Rectangle((1, 2), 34, 29, fc="white", ec=GRAY, lw=1, ls="--"))
    ax.text(18, 28, "GAN(画像を「生成」する技術)", ha="center", fontsize=10, fontweight="bold", color=NAVY)
    box(ax, 3, 17, 7, 6, "乱数 z", LIGHT, NAVY, 8.5)
    box(ax, 14.5, 17, 8, 6, "生成器 G", LTEAL, TEAL, 8.5)
    box(ax, 26.5, 17, 7.5, 6, "偽の画像", LIGHT, NAVY, 8.5)
    arrow(ax, 11.3, 20, 13.3, 20); arrow(ax, 23.5, 20, 25.5, 20)
    box(ax, 14, 5, 12, 6, "識別器 D\n本物か偽物か?", LRED, RED, 8.5)
    box(ax, 28, 5, 6, 6, "本物", LIGHT, NAVY, 8.5)
    arrow(ax, 31, 16, 24, 11.6)
    arrow(ax, 28, 8, 27, 8)
    ax.text(3, 14, "G と D が競い合って、\nGの画像が本物らしくなる", ha="left", va="center", fontsize=7.8, color=GRAY)
    # 右:敵対的サンプル
    ax.add_patch(Rectangle((39, 2), 34, 29, fc="white", ec=GRAY, lw=1, ls="--"))
    ax.text(56, 28, "敵対的サンプル(ノイズを足す技術)", ha="center", fontsize=10, fontweight="bold", color=NAVY)
    box(ax, 41, 17, 7, 6, "元の画像", LIGHT, NAVY, 8.5)
    box(ax, 51, 17, 6.5, 6, "+ 微小\nノイズ δ", LRED, RED, 8.5)
    box(ax, 60.5, 17, 11, 6, "学習済みの\n分類器(固定)", LIGHT, NAVY, 8.5)
    arrow(ax, 48.7, 20, 50.3, 20)
    arrow(ax, 58.2, 20, 59.8, 20)
    box(ax, 57, 5, 14.5, 6, "誤った答えを出す\n(例:風景→ヨット)", LRED, RED, 8.5)
    arrow(ax, 66, 16, 66, 11.6)
    ax.text(41, 12, "分類器の重みは動かさず、\n「入力」のほうを動かす", ha="left", va="center", fontsize=7.8, color=GRAY)
    save(fig, "fig4_gan_vs_adv.png")


# ---------- fig5: 電子透かし(エンコーダ/デコーダ) ----------
def fig_watermark():
    fig, ax = canvas(7.4, 3.6)
    ax.set_xlim(0, 74); ax.set_ylim(0, 36)
    ax.imshow(PHOTO, extent=(1, 13, 22, 31), aspect="auto", zorder=1)
    ax.text(7, 33, "元の画像", ha="center", fontsize=8.5)
    box(ax, 1, 7, 12, 8, "メッセージ\n1011 0010…\n(数十〜百数十bit)", LIGHT, NAVY, 8)
    box(ax, 18, 14, 13, 10, "エンコーダ\n(ノイズを作る\nネットワーク)", LTEAL, TEAL, 8.5)
    arrow(ax, 14, 26, 18.5, 21); arrow(ax, 14, 11, 18.5, 17)
    ax.imshow(PHOTO, extent=(35, 47, 22, 31), aspect="auto", zorder=1)
    ax.text(41, 33, "透かし入り画像\n(見た目は同じ)", ha="center", fontsize=8.5)
    arrow(ax, 31, 19, 34.5, 24.5)
    box(ax, 33, 5, 16, 9, "歪み(攻撃)層\nJPEG圧縮・リサイズ・\nぼかし・ノイズ", YEL, "#c9a227", 8)
    arrow(ax, 41, 21, 41, 14.8)
    box(ax, 54, 14, 11, 10, "デコーダ\n(ノイズから\n読み出す)", LTEAL, TEAL, 8.5)
    arrow(ax, 50, 9.5, 53.5, 17)
    box(ax, 60, 2, 13, 8, "復元した\nメッセージ", LIGHT, NAVY, 8.5)
    arrow(ax, 62, 13, 65, 10.7)
    ax.text(57, 29, "学習の目標:\n①画像が元と見分けがつかない\n②歪みを受けてもメッセージが\n   正しく戻る", fontsize=8, color=NAVY, va="center", ha="left")
    save(fig, "fig5_watermark.png")


# ---------- fig6: 署名フロー ----------
def fig_signing():
    fig, ax = canvas(7.4, 4.4)
    ax.set_xlim(0, 74); ax.set_ylim(0, 44)
    ax.text(1, 41.5, "【撮影時】署名して、ノイズに埋め込む", fontsize=10, fontweight="bold", color=NAVY)
    box(ax, 1, 29, 11, 8, "撮影した画像", LIGHT, NAVY, 8.5)
    box(ax, 17, 29, 14, 8, "指紋(ハッシュ)\n色が変わっても\n変わりにくい特徴", LTEAL, TEAL, 8)
    box(ax, 36, 29, 13, 8, "+ 時刻\n+ 機体の鍵ID", LIGHT, NAVY, 8.5)
    box(ax, 54, 29, 18, 8, "秘密鍵で署名\n(カメラ内の保護領域)", LRED, RED, 8)
    arrow(ax, 12.7, 33, 16.5, 33); arrow(ax, 31.7, 33, 35.5, 33); arrow(ax, 49.7, 33, 53.5, 33)
    box(ax, 54, 17, 18, 8, "ペイロード(約700bit)\n+ 誤り訂正で冗長化", LIGHT, NAVY, 8)
    arrow(ax, 63, 28.3, 63, 25.8)
    box(ax, 30, 17, 18, 8, "画像をタイルに分け\nノイズとして埋め込み", LTEAL, TEAL, 8)
    arrow(ax, 53.5, 21, 49.8, 21)
    box(ax, 1, 16.5, 24, 9, "ポイント:改変の検出は\n指紋の不一致で行う\n(ノイズの脆さに頼らない)", LRED, RED, 8)
    ax.text(1, 11.5, "【検証時】読み出して照合する(サーバー不要)", fontsize=10, fontweight="bold", color=NAVY)
    box(ax, 1, 1.5, 11, 7, "受け取った\n画像", LIGHT, NAVY, 8.5)
    box(ax, 17, 1.5, 14, 7, "ノイズから\nペイロードを読む", LTEAL, TEAL, 8.2)
    box(ax, 36, 1.5, 15, 7, "内蔵の公開鍵で\n署名を確認", LIGHT, NAVY, 8.2)
    box(ax, 56, 1.5, 17, 7, "画像の指紋を再計算\n一致:不変/不一致:改変", YEL, "#c9a227", 7.6)
    arrow(ax, 12.7, 5, 16.5, 5); arrow(ax, 31.7, 5, 35.5, 5); arrow(ax, 51.7, 5, 55.5, 5)
    save(fig, "fig6_signing.png")


# ---------- fig7: 改変の局所化 ----------
def fig_tamper():
    h, w = PHOTO.shape[:2]
    graded = np.clip(PHOTO * np.array([1.10, 1.0, 0.88]) + 0.02, 0, 1)
    edited = PHOTO.copy()
    yy, xx = np.mgrid[0:h, 0:w]
    blob = np.hypot(xx - 170, yy - 175) < 24
    edited[blob] = np.array([0.85, 0.15, 0.2])
    gy, gx = 6, 8
    fig, axs = plt.subplots(1, 3, figsize=(7.4, 2.9))
    titles = ["署名済みの元画像", "色調補正のみ\n→ 全ブロックの指紋が一致", "部分的に改変\n→ 該当ブロックだけ不一致"]
    for k, (a, im) in enumerate(zip(axs, [PHOTO, graded, edited])):
        a.imshow(im); a.axis("off"); a.set_title(titles[k], fontsize=8.5, pad=5)
        for i in range(gy):
            for j in range(gx):
                y0, y1 = i * h / gy, (i + 1) * h / gy
                x0, x1 = j * w / gx, (j + 1) * w / gx
                bad = False
                if k == 2:
                    bx0, bx1, by0, by1 = 170 - 24, 170 + 24, 175 - 24, 175 + 24
                    bad = not (x1 <= bx0 or x0 >= bx1 or y1 <= by0 or y0 >= by1)
                a.add_patch(Rectangle((x0, y0), x1 - x0, y1 - y0, fc=(RED if bad else "none"),
                                      ec=("white" if not bad else RED), lw=0.6,
                                      alpha=(0.45 if bad else 0.55)))
    fig.text(0.5, 0.01, "※画像を格子状のブロックに分け、ブロックごとに指紋を持たせる想定(概念図)", fontsize=7.5, ha="center", color=GRAY)
    plt.subplots_adjust(left=0.01, right=0.99, top=0.82, bottom=0.07, wspace=0.06)
    save(fig, "fig7_tamper.png")


# ---------- fig8: カメラ内パイプライン ----------
def fig_camera():
    fig, ax = canvas(7.4, 3.9)
    ax.set_xlim(0, 74); ax.set_ylim(0, 39)
    box(ax, 1, 22, 11, 10, "センサー\n(RAW)", LIGHT, NAVY, 9)
    box(ax, 17, 22, 28, 10, "画像処理エンジン(ISP)\nデモザイク → WB → ノイズ処理\n→ トーンカーブ → シャープネス", LIGHT, NAVY, 8.2)
    box(ax, 50, 22, 11, 10, "JPEG/HEIF\n出力", LIGHT, NAVY, 9)
    arrow(ax, 12.7, 27, 16.5, 27); arrow(ax, 45.7, 27, 49.5, 27)
    # 署名位置
    box(ax, 17, 5, 20, 9, "セキュアエレメント\n(秘密鍵を保持。\n外に出せない)", LRED, RED, 8)
    box(ax, 41, 5, 20, 9, "署名 + ノイズ埋め込み\n+ C2PAメタデータ付与", LTEAL, TEAL, 8)
    arrow(ax, 37.7, 9.5, 40.5, 9.5)
    arrow(ax, 51, 14.8, 53.5, 21.3, color=TEAL)
    arrow(ax, 7, 21.3, 18, 14.8, color=RED, ls="--")
    ax.text(1, 11.5, "案A:RAWに署名\n(最も厳密)", fontsize=7.8, color=RED, va="center")
    ax.text(63, 15, "案B:ISP出力に署名\n(現実的)", fontsize=7.8, color=TEAL, va="center")
    ax.add_patch(Rectangle((12, 33.3), 38, 4.2, fc=YEL, ec="#c9a227", lw=1))
    ax.text(31, 35.4, "スマホはここにAI処理(HDR・夜景・AIノイズ除去)が入る", ha="center", va="center", fontsize=7.8)
    save(fig, "fig8_camera.png")


# ---------- fig9: C2PAの連鎖 ----------
def fig_chain():
    fig, ax = canvas(7.4, 2.7)
    ax.set_xlim(0, 74); ax.set_ylim(0, 27)
    box(ax, 1, 9, 18, 13, "① 撮影\nカメラが署名\n「機種・時刻・指紋」", LTEAL, TEAL, 8.5)
    box(ax, 28, 9, 18, 13, "② 現像・色調補正\n編集ソフトが再署名\n「色補正のみ」を記録", LIGHT, NAVY, 8.5)
    box(ax, 55, 9, 18, 13, "③ 加工・投稿\n加工の内容を記録\n(生成AI使用ならその旨も)", YEL, "#c9a227", 8.5)
    arrow(ax, 20.5, 15.5, 27, 15.5, "引き継ぐ", fs=7)
    arrow(ax, 47.5, 15.5, 54, 15.5, "引き継ぐ", fs=7)
    ax.text(37, 3.5, "各段階の署名者の証明書をたどって検証。鍵の漏えい時は証明書を失効させる", ha="center", fontsize=8.2, color=NAVY)
    save(fig, "fig9_chain.png")


if __name__ == "__main__":
    fig_overview(); fig_classifier(); fig_adversarial(); fig_gan_vs_adv()
    fig_watermark(); fig_signing(); fig_tamper(); fig_camera(); fig_chain()
    print("ok")
