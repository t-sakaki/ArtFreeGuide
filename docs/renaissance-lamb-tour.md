# ルネサンスの子羊 — 作品資料と運用

4作品の画像は、同名異作を避けるため Commons のファイルを特定して使用する。画像は改変せずにブラウザ表示する。原画は著作権保護期間満了。画像のライセンスは以下のファイルページに従う。所蔵館と解説の出典を作品ページにも記載する。

| 作品 | 所蔵・制作年 | 作品資料 | 使用画像・ライセンス |
| --- | --- | --- | --- |
| 聖アンナと聖母子 | ルーヴル（INV 776）、1503年頃着手・1519年未完 | [ルーヴル作品台帳](https://collections.louvre.fr/ark:/53355/cl010066107) | [Commons（ルーヴル、RMN / René-Gabriel Ojéda）](https://commons.wikimedia.org/wiki/File:Leonardo_da_Vinci_-_La_Vierge,_l%27Enfant_J%C3%A9sus_et_sainte_Anne_(Louvre).jpg)、PD-Art |
| 子羊のいる聖家族 | プラド P000296、1507年 | [プラド作品ID](https://www.museodelprado.es/coleccion/obra-de-arte/wd/828f13e3-5a4e-4107-b0a4-5607d17dfd66)、[Royal Collection Trustの作品写真の解説](https://www.rct.uk/group/381/content/collections/raphael-collection/holy-families-madonna-and-child/holy-family-with-the-lamb) | [Commons（プラド）](https://commons.wikimedia.org/wiki/File:Raffaello_Sanzio_-_La_Sagrada_Familia_con_un_cordero.jpg)、PD-Art。1504年版と混同しない |
| 神秘の子羊の礼拝 | ゲント聖バーフ大聖堂、祭壇画1432年完成 | [MSK Gent](https://www.mskgent.be/en/exhibitions/heavenly-details) | [Commons（Lamgods open.jpgから中央部分を抽出）](https://commons.wikimedia.org/wiki/File:Ghent_Altarpiece_-_Adoration_of_the_Mystic_Lamb.jpg)、PD-Art。下段中央パネルのみ |
| 洗礼者聖ヨハネ（パガニョッティ三連祭壇画左翼） | ナショナル・ギャラリー NG747.1、1480年頃 | [美術館作品台帳](https://www.nationalgallery.org.uk/paintings/hans-memling-saint-john-the-baptist-1) | [Commons（The Yorck Project / Amadalvarez）](https://commons.wikimedia.org/wiki/File:Hans_Memling_035_Pagagnotti_esquerra.jpg)、[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)。公開画像は提供元の左翼抽出画像、表示上の変更なし。NG6275.2（ドンネ三連祭壇画）と混同しない |

## ページ

- `/renaissance-lamb`（テーマツアー）
- `/the-virgin-and-child-with-saint-anne`
- `/the-holy-family-with-a-lamb`
- `/the-adoration-of-the-mystic-lamb`
- `/saint-john-the-baptist-pagagnotti-triptych`

日本語の初回案内は、作品資料に基づき執筆した概要・標準・詳細を `/api/chat` の通常のアーカイブ経路で保存する。既存の承認済み解説・再生成や他言語の生成は従来どおり。新規4作品はテーマソングの自動生成をしない。新しい音源・TTSジョブは投入しない。

メンテナー向け: `names.data.json` に2作家・4作品を追加した。Supabase 側の辞書同期を行う場合は、DB側の追加・変更がないか先に差分を確認して既存の同期手順を用いる。未適用のDBへ直接書き込まない。画像のカタログ登録は `/api/artwork-image` の既存経路に従う。
