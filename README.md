# Prompt Effect Forge Neo

**v1.0.7** 別タブでカスタムプリセットを切り替えたり更新したりしたとき、古い画面からの上書きや削除を防ぎます。削除確認中に内容が変わった場合は、最新版を確認してから削除してください。

JSONの取り込みが途中で止まった場合は、画面を開いたまま「未保存分を再試行」を押すと残りだけを追加できます。別のファイルを選ぶと、前のファイルの確認内容は取り消されます。

<img width="1808" height="903" alt="Clip_7" src="https://github.com/user-attachments/assets/69b8b2c3-e97b-4936-b534-8fd7a5ca9801" />


Krea2 BBOX由来の176件と追加エフェクト36件（見本画像付き）を、Forge Neoで選んでPositiveへ挿入する独立拡張です。元の英語効果文・Boost・画像を保持しています。日本語／英語の表示に対応します。

## 導入

### Forge Neo の画面からインストール

1. Forge Neo で **Extensions → Install from URL** を開きます。
2. **URL for extension's git repository** に、次の URL を貼り付けます。

   ```text
   https://github.com/ukr8b3g-cmyk/Prompt-Effect-Forge-Neo.git
   ```

3. **Specific branch name** は空欄のまま、**Local directory name** に `prompt-effect-forge-neo` を入力して **Install** を押します。
4. インストールが完了したら、**Installed → Apply and restart UI** を押します。**Apply and quit** と表示される場合は、終了後に Forge Neo を起動します。
5. 再起動後、**Prompt Effect** タブ、または txt2img／img2img の **Prompt Effect** バーを開きます。

### ZIP からインストール

1. [Releases](https://github.com/ukr8b3g-cmyk/Prompt-Effect-Forge-Neo/releases) からインストール用ZIPをダウンロードします。
2. ZIPを展開し、`prompt-effect-forge-neo` フォルダーを Forge Neo の `extensions` に入れます。
3. Forge Neo の UI を再起動します。

どちらの方法でも、追加のパッケージやモデルは不要です。

## 操作

1. txt2img／img2imgのプロンプト領域にある**Prompt Effect**バーから、通常タブ・サイドパネル・別ブラウザータブを開きます。Background Prompterがある場合、その下へバーを配置します。
2. 画像カードを1つ選び、必要なら写真／アニメのStyle Boostを選びます。同じBoostをもう一度押すと解除できます。
3. **Enable**をONにして**Generate**を押すと、選択中の効果が生成時のPositiveに加わります。Forge Neo Generation Queueからの生成にも対応します。プロンプト入力欄はそのままです。
4. 生成前に文章を編集する場合は、**txt2imgへ挿入**または**img2imgへ挿入**を押します。カーソル位置に挿入し、選択範囲があれば置き換えます。入力欄に同じ効果文がある場合は、Generateで重複して追加しません。

### EnableとStyle Boost

- 外側バーの**Enable**は、生成時の自動追加を切り替えます。手動のInsertはOFFでも使えます。OFFにしても挿入済みの文章は残ります。初回はOFFです。同じブラウザープロファイルで同じWebUIを開き直すと、最後に選んだ状態を復元します。内側には重複するEnableを置きません。
- **Enable Style Boost（スタイルブーストを有効）**は、写真／アニメの追加文だけをON／OFFにします。OFFでも基本の効果文を挿入できます（効果文が空でない場合）。

2つは独立しています。拡張全体をONにしてもBoostはONになりません。Photo／Animeを押すとそのBoostを選び、同じボタンをもう一度押すと解除します。BoostのチェックをOFFにしても最後の種類を記憶し、再びONにすると戻します。プレビュー・Custom本文・保存済み原文・挿入済み文章は区別して保持します。

## お気に入り・履歴

カード右上の**お気に入り**で登録し、**お気に入り済み**を押すと解除できます。登録・解除だけでは選択中の効果やプロンプトを変更しません。組み込み効果と保存済みカスタムの両方に対応します。カスタムはカテゴリの**カスタム**から選べるほか、**すべてのカテゴリ**にも表示されます。

通常タブ・サイドパネル・別ブラウザータブのすべてで、**すべて → 最近使用 → お気に入り**の順です。Background PrompterのシリーズUIに合わせています。開いたときは**検索欄を空・カテゴリをAll categories・表示をAll**に戻し、全件表示から始めます。通常タブ・パネルの開き直し、別タブの再読み込みも同じです。表示条件は画面ごとに管理し、表示中は検索とカテゴリを各絞り込みに適用します。履歴は効果を選択した順に最新20件を表示し、同じ効果は重複しません。

お気に入りと履歴は同じブラウザープロファイル・オリジン・ベースパスに保存し、通常タブ・サイドパネル・別タブで共有します。再読み込みしても残ります。お気に入りと履歴は端末移動用のCustom JSONには含みません。

## カスタム

**カスタムへコピー**で組み込み効果の原文を編集できます。Boostは本文に混ぜず、プレビューの計算時に追加します。保存は読み込んだプリセットを更新し、別名で保存は新しいプリセットを作ります。削除しても編集中の本文は残ります。同名の自動上書きは行いません。

保存先は同じブラウザープロファイル・オリジン・ベースパスのlocalStorageです。名前80文字、本文12,000文字まで。保存容量やアクセス制限で失敗した場合は画面に表示し、編集内容を保持します。端末・ポート・プロファイルを移る場合はJSONを書き出して取り込んでください。元ComfyUIの`[{"name":"...","text":"..."}]`形式も取り込めます。取り込み前に追加予定・改名・拒否理由を表示します。専用のバックアップは書き出し・取り込みともに16MiB・50,000件まで、配列形式の取り込みは2MiB・500件までです。復元先にも十分なブラウザーの空き容量が必要です。

別タブの挿入先は開いた元のWebUIに固定されます。元のWebUIを再読み込みした場合は**再接続**してください。応答がない場合に自動再送はしません。反映済みの可能性があるため、元のPositiveを確認してから再操作してください。

## 検証

```powershell
python tools/verify_assets.py
node --check javascript/prompt_effect.js
node --test tests/core.test.cjs tests/transport.test.cjs tests/library.test.cjs tests/controls.test.cjs tests/generation.test.cjs tests/custom-actions.test.cjs
```

上のコマンドで、カタログと画像の照合、JavaScriptの構文、生成時の自動追加・挿入・同期・カスタム・Enable／Boostの回帰テストを実行できます。

## English

**v1.0.7** Stale tabs can no longer overwrite or delete an updated custom preset. If the preset changes during confirmation, review the latest version before deleting it.

If a JSON import stops partway through, keep the page open and select **Retry unsaved presets** to add only the remaining items. Selecting another file cancels the previous preview.

An independent Forge Neo extension containing the original 176 Krea2 Prompt Effect presets and 36 additional effects, each with a preview image. Select an effect, inspect its preview, and explicitly insert it into the txt2img or img2img Positive prompt. It supports a regular tab, side panel and linked browser tab, exclusive Photo/Anime Boost, browser-stored Custom presets, and JSON import/export. With Enable on, Generate adds the selected effect to the submitted Positive prompt for txt2img, img2img and Forge Neo Generation Queue, leaving the input field untouched. Use Insert to place editable text in the prompt field. Generate skips the selected effect when the same text is already in the prompt.

### Installation

1. Open **Extensions → Install from URL** in Forge Neo.
2. Paste the following URL into **URL for extension's git repository**.

   ```text
   https://github.com/ukr8b3g-cmyk/Prompt-Effect-Forge-Neo.git
   ```

3. Leave **Specific branch name** blank, enter `prompt-effect-forge-neo` in **Local directory name**, and click **Install**.
4. After installation, go to **Installed → Apply and restart UI**. If the button says **Apply and quit**, launch Forge Neo again after it closes.
5. Open the **Prompt Effect** tab or the **Prompt Effect** bar in txt2img or img2img.

For a manual installation, download the install ZIP from [Releases](https://github.com/ukr8b3g-cmyk/Prompt-Effect-Forge-Neo/releases), extract its `prompt-effect-forge-neo` folder into Forge Neo's `extensions` directory, and restart the UI.

Both methods use the bundled assets and require no additional packages or models.

The outer Enable controls automatic application on Generate. Manual Insert is available with Enable on or off. Turning it off keeps the text already in the prompt field. It starts off on first use, and reopening the same WebUI in the same browser profile restores the last setting you selected. The regular tab, side panel and browser picker contain only Enable Style Boost, which controls the optional Photo/Anime phrase. Turning Boost off leaves the base effect insertable. The two states synchronize and persist independently; re-enabling Boost restores its last choice.

Use each card's Favorite/Favorited button to add or remove favorites. All/Recent/Favorites is the order in the regular tab, side panel and browser tab, following the Background Prompter layout. Recent shows the 20 most recently selected effects without duplicates. Favorites and history include saved Custom presets, persist in this browser/origin/base path, and synchronize across tabs. They are separate from Custom JSON exports.

Every view opens with Search empty, All categories selected, and the All filter active. Returning to the regular tab, reopening the side panel, or opening/reloading a browser picker starts with all effects. Each view owns its browsing conditions, so another view's search/category is not reapplied during connection or synchronization.

Custom data belongs to the browser profile, origin and base path; export JSON to move it. Native JSON backups support up to 16 MiB and 50,000 presets in either direction. Plain arrays are limited to 2 MiB and 500 entries. Check available browser storage before restoring. Reconnect a picker after reloading the original WebUI. A timed-out insertion is never retried automatically; check the original prompt first.

See [NOTICE](NOTICE.md) for fixed upstream sources and asset provenance.
