# 單機職業與素材追蹤

2026-12-30 職業目錄基準為 b248d390，預設組合驗證基準為 9a9a8dac，專精重置驗證包含本次變更。下表依 admin/talents.json 的 jobs 與 nodes 統計。技能欄列出職業目錄中的 ID，包含沿用技能，不把同名技能重複算成新增內容。各節點的等級、依賴、圖示與數值以該檔為準。

## 職業進度

- 一轉 9 職。scripts/test-starter-rules.mjs 驗證男女初始角色。各職仍需逐一實測完整遊玩流程。
- 二轉 14 職。scripts/test-second-job-rules.mjs 已驗證城堡結算、42 組專精、1,050 個天賦節點與圖示、84 次技能建構檢查及舊巫師進度。仍待驗證實際瀏覽器從轉職任務到結算、重新登入和施放技能的整段流程。忍者和神槍手未列二轉分支。舞孃及其他適用分支需另查。
- 三轉及四轉均未列於此目錄。職業路線、任務、技能效果、裝備與地圖尚待實作驗證。保留未知職業欄位的測試不代表可玩。
- 預設組合卡普拉沿用原版 npc_kafra、裝備圖示及繁中介面。每角顯示 3 格，單機服務支援 10 格。預設另存本機，未納入可攜式角色備份。離線測試涵蓋 69 組一、二轉配置的儲存與讀取。劍士轉騎士再登入後仍保有舊預設，跨職套用仍依原版限制。三、四轉僅測試未知資料保留。
- 二轉專精重置沿用原版 200 卡普拉點數。14 職 × 3 分支以原生城堡結算建立測試角色，經瀏覽器離線服務重置，檢查保留一轉天賦及其他資料。城堡本身仍受 prepare-worker-engine.py 的 story 排除條件限制，不能視為已開放轉職。
- 本輪檢查 23 職男女身體 46 組、男女頭部 147 組的圖集與調色盤解碼，32,761 個影格座標均在圖片內。男性 0 號髮型不存在，測試角色須使用有效編號。缺圖時保留原外觀設定的顯示替代仍待處理。
- 本輪未調整職業、技能、怪物或獎勵數值。

| 階段 | 職業 | 前職 | 天賦節點 | 目錄技能 ID |
| --- | --- | --- | ---: | --- |
| 1 | 劍士 (swordsman) | — | 54 | bash, magnum, sword_dance, shield_bash, provoke, demoralizing_shout, endure, hp_recovery |
| 1 | 魔法師 (mage) | — | 52 | firebolt, coldbolt, lightning, soul_strike, napalm, fire_wall, frost_diver, sight, thunderstorm |
| 1 | 弓箭手 (archer) | — | 46 | double_strafe, arrow_shower, arrow_rain, arrow_repel, retreat, arcane_shot, fire_arrow, concentration |
| 1 | 服事 (acolyte) | — | 52 | heal, holy_light, ruwach, decrease_agi, signum_crucis, aqua_benedicta, blessing, holy_smite |
| 1 | 盜賊 (thief) | — | 52 | envenom, sand_attack, hiding, throw_stone, poison_bomb, shadowstep, fan_of_knives, caltrops |
| 1 | 商人 (merchant) | — | 49 | mammonite, cart_revolution, zeny_rain, cart_rush, vending, crazy_uproar, enlarge_weight |
| 1 | 跆拳少年 (taekwon) | — | 46 | tornado_kick, heel_drop, roundhouse, counter_kick, sprint |
| 1 | 忍者 (ninja) | — | 46 | shuriken, kunai, huuma, flaming_petals, lightning_strike |
| 1 | 神槍手 (gunslinger) | — | 47 | triple_action, rapid_shower, spread_attack, desperado, ground_drift, tracking |
| 2 | 騎士 (knight) | swordsman | 75 | bash, magnum, sword_dance, shield_bash, provoke, demoralizing_shout, endure, hp_recovery |
| 2 | 十字軍 (crusader) | swordsman | 75 | bash, magnum, sword_dance, shield_bash, provoke, demoralizing_shout, endure, hp_recovery |
| 2 | 巫師 (wizard) | mage | 75 | firebolt, coldbolt, lightning, soul_strike, napalm, fire_wall, frost_diver, sight, thunderstorm |
| 2 | 賢者 (sage) | mage | 75 | firebolt, coldbolt, lightning, soul_strike, napalm, fire_wall, frost_diver, sight, thunderstorm |
| 2 | 獵人 (hunter) | archer | 75 | double_strafe, arrow_shower, arrow_rain, arrow_repel, retreat, arcane_shot, fire_arrow, concentration |
| 2 | 吟遊詩人 (bard) | archer | 75 | double_strafe, arrow_shower, arrow_rain, arrow_repel, retreat, arcane_shot, fire_arrow, concentration |
| 2 | 祭司 (priest) | acolyte | 75 | heal, holy_light, ruwach, decrease_agi, signum_crucis, aqua_benedicta, blessing, holy_smite |
| 2 | 武僧 (monk) | acolyte | 75 | heal, holy_light, ruwach, decrease_agi, signum_crucis, aqua_benedicta, blessing, holy_smite |
| 2 | 刺客 (assassin) | thief | 75 | envenom, sand_attack, hiding, throw_stone, poison_bomb, shadowstep, fan_of_knives, caltrops |
| 2 | 流氓 (rogue) | thief | 75 | envenom, sand_attack, hiding, throw_stone, poison_bomb, shadowstep, fan_of_knives, caltrops |
| 2 | 鐵匠 (blacksmith) | merchant | 75 | mammonite, cart_revolution, zeny_rain, cart_rush, vending, crazy_uproar, enlarge_weight |
| 2 | 鍊金術師 (alchemist) | merchant | 75 | mammonite, cart_revolution, zeny_rain, cart_rush, vending, crazy_uproar, enlarge_weight |
| 2 | 拳聖 (star_gladiator) | taekwon | 75 | tornado_kick, heel_drop, roundhouse, counter_kick, sprint |
| 2 | 悟靈士 (soul_linker) | taekwon | 75 | tornado_kick, heel_drop, roundhouse, counter_kick, sprint |

## 素材版本與核對範圍

- 來源為同一倉庫 client/assets，依 client/assets/manifest.json 取得路徑。沿用原作 credits.html 及 legal.html。依專案持有人授權聲明處理，尚未逐檔獨立核實公開散布條款。未匯入外部素材。
- 本次建置 assets/ 下 9,390 個路徑共 6,751 種 SHA-256。9,387 個與 reference/assets-lock.json 的 7e733d390 版相符。差異為 manifest.json 及 sprites/pet_ms008.json、sprites/pet_ms008.png，均已存在基準分支，保留待核對。實際部署檔案版本依 sw.js 的 FILES 對照。不可因內容相同直接刪除舊路徑。
- 上表各職均已核對職業圖示、天賦圖示、男女身體 JSON、圖集及調色盤路徑。各身體資料有 idle、walk、attack、cast、hurt、dead 的方向陣列。這項檢查未驗證每幀顯示或武器、頭飾套用。額外身體圖集不代表已有對應可玩職業。
- 傷害測試沿用 maps/endless、波利與原版試配介面。後續須補各職技能特效對照、缺圖替代及逐職離線視覺測試。

## 2026-12-30 劇情獎勵及轉職驗證（基準 0313975a）

- 9 個一轉職業的男女角色共 18 組沉船獎勵，14 個二轉職業的男女角色共 28 組城堡獎勵與轉職。測試使用原版角色投影及隔離的瀏覽器 Worker。驗證內容為單次領獎、保留角色等級 70、城堡二轉後職業等級 1，以及重新開啟 IndexedDB。未開放玩家端劇情，仍需串接正式存檔及任務流程。
- 核對既有背景與 Pages 檔案內容相同。client/assets/stages/sunken.jpg 的 SHA-256 為 06cc8b93712b9c017a35ee2bdd919ef5a129be6ef9e1150b3f8a7f8a9111e6ec，prt_castle.jpg 為 d16a5c806f1daf462b194c1770eea276a73ef72476eb5437baecd0a7b16efd26。沿用上列來源與授權說明，未引入新素材。
- 一至四轉目錄、技能、外觀及數值無變動，三、四轉尚未實作。

## 2026-12-30 髮型顯示相容性（基準 fbcecf97）

- 使用既有 client/assets/manifest.json 的 characters.heads。男 64 組、女 83 組，均核對 JSON、圖檔及調色盤的 PNG 標頭與色盤數。來源及使用範圍沿用本表，未新增或移除素材。
- Pages 角色繪圖時若髮型 ID 不在目錄，暫用同一性別的 parts/head_1_m.json 或 parts/head_1_f.json 及其 PNG、pal.png。版本以 cache-manifest.json 各路徑的 SHA-256 為準。僅替代顯示，不改角色設定。無法處理任意圖檔損壞、缺少身體或未知性別。
- 一轉、二轉職業及技能清單不變。三、四轉尚未實作。後續補足各職裝備、頭飾及動畫逐幀驗證。

## 2026-12-30 劇情存檔介面（基準 3294e934）

- 隔離測試通過沉船獎勵、城堡騎士轉職、敗場修正、登入切換、存檔競爭與重送。原生劇情測試維持沉船 18 組、城堡 28 組。一般玩家入口未啟用劇情，尚待完整任務及實戰驗證。
- 二轉 14 職規則、1,050 個天賦節點與圖示、84 個技能建構及 42 組專精配置通過。未變更一、二轉數值與技能，三、四轉尚未實作。
- 9,390 個素材路徑與既有線上清單一致。沿用原來源及授權紀錄，未加入新素材。實測一、二轉男女頭部選擇及舊髮型入城，尚未逐幀驗證。

## 2026-12-30 劇情成就計數（基準 8b1ed48e）

- 沉船 18 組、城堡 28 組測試角色均確認首次結算只計一場、一勝、一次擊殺。另測敗場、帳號既有及部分缺漏的累計值、重送與拒絕異常寫入。僅限隔離測試，劇情轉職未開放。
- 14 個二轉職業通過既有規則測試。未新增技能、調整平衡或開放三、四轉。既有 9,390 個素材路徑與線上版本雜湊一致，來源與授權清單不變。

## 2026-12-31 城堡轉職前備份（基準 82387908）

- 隔離版新增最近一次城堡轉職的帳號存檔備份。測試確認復原後可重新取得任務選項，原結算重送遭拒。後續需驗證重打、跨角色與復原介面。正式入口尚未開放轉職。
- 二轉 14 職、1,050 個天賦節點與圖示、84 次技能建構、42 組專精及舊巫師測試通過。沒有調整平衡或新增技能。三、四轉未實作。
- 9,390 個素材與原線上清單一致，來源與授權紀錄不變。實測一、二轉男女頭部選取與舊髮型角色進城。未新增素材。

## 2026-12-31 城堡二轉復原回歸（基準 57bc9f8）

- 新增跨角色備份輪替、寫入失敗及兩個連線競爭復原的測試。模擬儲存層通過 10 次。另新增復原後重新打城堡、轉職及領獎的原生測試，結果以本次提交的 native-worker 為準。
- 一、二轉職業與技能清單不變。劇情入口仍關閉，三、四轉未實作。未更動平衡、素材來源、授權或部署檔案，未重新驗證全套素材。

## 2026-12-31 劇情出戰寵物（基準 a2c84b0）

- 一轉 9 職沉船、二轉 14 職城堡男女各 6 組結算，原生引擎共 276 組通過。隔離版接受出戰寵物每 5 秒增加 1 點親密度，上限 1,000，勝敗皆計。保留裝備及寵物擴充欄位。城堡復原及重打測試見本次 native-worker。
- 未開放劇情轉職，未新增技能或調整平衡。三、四轉尚未實作。沒有新增或替換素材，來源及授權清單不變。未重新核驗全部圖檔。

## 2026-12-31 劇情升級與天賦保留（基準 a574901）

- 9 個一轉職業沉船、14 個二轉職業城堡，男女各驗證勝利、失敗與滿級，共 138 組。各一轉選用一項無前置天賦，核對轉職前後的天賦、素質與裝備欄。Chromium 143 另驗證劍士轉騎士、復原及重打後的經驗值與天賦。尚未驗證所有技能的實戰效果。
- 僅修正隔離劇情結算驗證，未變動升級曲線、職業平衡、公開入口或素材。三、四轉尚未實作。沿用原素材及來源清單，未重驗全部素材。

## 2026-12-31 劇情成就與多節點天賦（基準 8798855）

- 沉船 9 職、城堡 14 職，各測男女與一轉三條天賦分支。依原生規則各配 15 點，至少 3 個節點，138 組均保留天賦、裝備欄、舊職業和通關紀錄。另拒絕 1,104 次異常成就修改。
- 這是隔離結算測試，尚未開放劇情轉職。技能實際施放、三轉與四轉仍待開發驗證。本輪未調整數值、外觀及素材，來源與授權清單不變。

## 2026-12-31 同帳號角色的劇情紀錄（基準 728e446）

- 一轉 9 職沉船與二轉 14 職城堡，男女各驗證勝利、未完成劇情與既有帳號歷史，共 138 組。測試保留未出戰角色、MVP 與共用通關紀錄。城堡敗場另通過隔離瀏覽器重送測試。
- 劇情入口仍關閉，未新增技能或調整平衡，三、四轉尚未實作。素材與授權清單不變。線上快取清單及 Service Worker 均含 9,390 筆素材路徑，未驗證所有檔案內容。

## 2026-12-31 沉船獎勵與線上角色圖集（基準 0fcb8bb）

- 一轉 9 職男女合計 32 組沉船武器選擇、18 組敗場通過，拒絕 214 次錯誤領取紀錄。隔離測試通過，未開放劇情入口。二轉 14 職城堡結算仍通過男女共 28 組。技能實戰、三轉與四轉尚待完成。
- 從 Pages 讀取一、二轉共 23 職男女身體圖集、調色盤及 JSON，138 檔均符合線上 sw.js 的 SHA-256。圖片可解碼，檔名引用正確，9,808 個影格均未越界。未驗證實際動作播放及所有素材。本次未新增素材或調整平衡，來源及授權清單不變。

## 2026-12-31 劇情成就擴充欄位與舊角色補發（基準 b092e47）

- 隔離版一轉 9 職沉船及二轉 14 職城堡，男女勝敗共 92 組保留舊成就擴充欄位，拒絕 460 次異常修改。另驗證 46 組同帳號未出戰角色的舊沉船補發。尚未啟用正式補發或劇情轉職。
- 對照線上 sw.js，一轉 444 個天賦節點引用 417 個圖示路徑，二轉 1,050 個節點引用 1,037 個圖示路徑，均有 PNG 類型、大小和 SHA-256 紀錄。僅核對清單，未逐檔下載驗證。素材、授權、技能及平衡不變。三轉、四轉尚未實作。

## 2026-12-31 舊沉船武器補發前置檢查（基準 8da1edf）

- 隔離測試涵蓋一轉 9 職與二轉 14 職路線的男女共 46 組。測試對象是同帳號未出戰的一轉角色，補發後再由出戰角色結算沉船或城堡。未開放正式補發、劇情或轉職。未新增職業、技能或調整平衡，三轉及四轉仍待實作。
- 逐檔解碼倉庫內一轉 444 節點與二轉 1,050 節點共用的 1,389 個相異 PNG 圖示，SHA-256 均符合線上 sw.js。核對的是倉庫檔案與線上清單，未逐一下載線上圖示。Chromium 143 通過一二轉男女頭部替代與有效髮型選擇。未新增素材，來源及授權清單不變。

## 2026-12-31 沉船補發紀錄與武器檢查（基準 3bb2299）

- 一轉 9 職沉船及二轉 14 職城堡共 46 組男女測試，驗證同帳號一轉舊角色的武器補發。拒絕 276 組不完整或矛盾的領取標記、368 組異常武器。已領取後賣掉武器不會再補發。僅限隔離測試，正式劇情與轉職仍未開放。
- 從原生沉船選項取得 13 種武器編號，逐一核對 Pages 的 assets/items/{編號}.png。全部可解碼，大小、SHA-256 符合線上 sw.js，Git 物件雜湊符合倉庫 client/assets/items/。沒有新增或修改素材、授權、外觀、技能及平衡。三轉、四轉未實作。

## 2026-12-31 沉船補發復原（基準 06deb8e）

- 隔離測試涵蓋一轉 9 職沉船及二轉 14 職城堡的男女共 46 組存檔。撤銷與重新套用的對象為同帳號未出戰的一轉角色。復原前後逐字比對存檔內各項資料，重新套用沿用同一件武器、詞綴和識別碼。未開放正式補發、劇情或轉職。
- 逐一下載 Pages 的 13 種沉船候選武器圖示，均可解碼且大小、SHA-256 符合線上 sw.js。未新增或替換素材，來源及授權清單不變。職業、技能與平衡未調整，三轉及四轉尚未實作。

## 2026-12-31 沉船武器詞綴驗證（基準 644a7c2）

- 原生一轉 9 職男女初始角色、二轉 14 職城堡結算與 42 組專精測試通過。檢查 1,050 個天賦節點與圖示路徑、84 次技能建構及舊巫師結算。尚未驗證完整轉職任務與實戰施法。三、四轉尚未實作。本次沒有職業或平衡調整。
- 以原生抽取函式逐一驗證 13 種沉船候選裝備的 252 組詞綴。限本版新補發的品質 2、階級 1、物品等級 15 裝備。第二條可抽貫穿的編號為 1607、1711、13150。未修改現有裝備或掉落機率。
- 逐一下載 Pages 上的 13 張 assets/items/{編號}.png，解碼成功且與倉庫 client/assets/items/ 逐位元組相同，檔案大小及 SHA-256 符合線上 sw.js。未新增素材，來源與授權紀錄不變。

## 2026-12-31 共用倉庫的沉船獎勵（基準 4b8331b）

- 一轉 9 職男女共 18 組角色，逐一以原生結算測試 32 種武器選擇。另一角色已領同款武器時，只有結算紀錄、領取標記、武器識別碼及內容吻合，才容許隔離測試補發。320 組歸屬不明或紀錄衝突案例均未寫入。正式補發與劇情仍未開放。
- 二轉 14 職、42 組專精、1,050 個天賦節點與圖示路徑、84 次技能建構及舊巫師結算通過。尚未驗證完整任務與實戰施法。三轉、四轉尚未實作。職業數值、平衡與素材授權清單未變。
- 從 Pages 下載 13 張沉船武器圖示，均可解碼且與倉庫 client/assets/items/ 原檔相同，大小及 SHA-256 符合線上 sw.js。未新增或替換素材。

## 2026-12-31 備份還原保護（基準 1f97766）

- 一轉 9 職男女初始角色、二轉 14 職原生城堡結算、42 組專精、1,050 個天賦節點及圖示、84 次技能建構與舊巫師結算測試通過。原版介面檢查一、二轉男女頭部顯示與替代。仍需驗證完整任務與實戰施法。三、四轉未實作。
- 線上 13 張沉船武器圖示均能解碼，內容與 client/assets/items 原檔一致，大小及 SHA-256 符合線上清單。新版與前版各 9,443 個檔案逐一核對大小及 SHA-256，差異僅 offline-api/backup-manager.mjs 與 offline-api/local-api.mjs。未變動素材、來源、授權或職業平衡。

## 2026-12-31 角色還原預覽與原生技能模擬（基準 72df5e5）

- 上表一、二轉每一列的技能 ID 均出現在本輪 scripts/test-gameplay-skills.mjs 的技能測試結果。全引擎共 199 種技能，396 組等級案例各模擬 30 秒，168 種主動技能都有施放紀錄。另測 69 組職業分支配置、14 個關卡初始化與升級，共 480 項通過。單技案例以測試角色獨立載入，未驗證各職業透過正式任務取得及裝備後的完整操作，也未證實每個傷害或增益數值。
- 一轉 9 職男女初始角色、二轉 14 職城堡結算、42 組專精、1,050 個天賦節點與圖示、84 次技能建構、舊巫師結算通過。三、四轉尚未實作。匯入保留未知職業和技能欄位。未調整職業平衡。
- 一、二轉男女頭部選擇及缺圖替代通過。從 Pages 下載並解碼 13 張沉船武器圖示，皆與 client/assets/items 原檔相同，符合線上清單的大小及 SHA-256。前後兩版各 9,443 個檔案逐一驗證，僅 offline-api/backup-manager.mjs 與 offline-api/local-api.mjs 改變。未新增素材，來源與授權不變。

## 2026-12-31 巫師三系起始技能與城堡復原（基準 5bd1572）

- 以隔離角色分別完成魔法師轉巫師的原生城堡結算。職業等級 1 時保留一轉天賦，拒絕選錯專精的寫入。透過本機 API 儲存二轉天賦，重新登入並核對角色與帳號資料。Chromium 的原生引擎從技能選單取得下列各技能，每組在平坦測試場模擬 15 秒，施放次數與該技能的傷害均大於零。未驗證完整任務、正式戰鬥介面、動畫與精確傷害公式。
- 對照 admin/talents.json 與線上 sw.js，一轉 444 節點的 417 個圖示路徑及二轉 1,050 節點的 1,037 個圖示路徑均有本機原檔，逐張解碼及比對大小、SHA-256 成功。下列三張另自 Pages 實際下載，內容與倉庫一致。均沿用既有 Coffee 素材與來源紀錄，本次無新增素材或授權異動。

| 天賦 | 技能 | 倉庫圖示 | SHA-256 前 12 碼 |
| --- | --- | --- | --- |
| wizard.0.s1 | meteor_storm | client/assets/icons/wz_meteor.png | 57df0251830a |
| wizard.1.s1 | frost_nova | client/assets/icons/wz_frostnova.png | 3b4897e3cacc |
| wizard.2.s1 | jupitel_thunder | client/assets/icons/wz_jupitel.png | 9daeab76de55 |

- 一轉 9 職男女初始角色、二轉 14 職城堡結算、42 組專精、1,050 個天賦節點與圖示、84 次技能建構及舊巫師結算通過。其餘 13 職尚待相同的瀏覽器施放驗證。三、四轉未實作。未更動職業、裝備、經驗值或獎勵。

## 2026-12-31 二轉全職業起始技能驗證（基準 3fe0fa1）

- 原版城堡結算使用隔離角色，每個專精各一份存檔。驗證一轉天賦保留、錯誤專精拒寫、正確天賦儲存、重啟本機 API 後重新登入，以及角色與帳號資料一致。原生戰鬥模擬從技能選單取得技能，保留初始裝備，每組 15 秒。
- 31 組檢查施放與該技能的正傷害，7 組檢查有來源的增益，另測睡眠、弱化、低血量治療及受擊反擊。未驗證正式城堡任務、完整戰鬥介面、每項附加效果、精確數值或動畫。城堡入口仍未開放。三、四轉未實作，未變更平衡。
- 下表括號為 client/assets/icons/ 下的 PNG 檔名（省略 .png），對應 admin/talents.json。從 Pages 逐張取得 42 張圖示，均可解碼、與原檔相同，大小及 SHA-256 符合線上 sw.js。沿用既有來源與授權紀錄，無新增素材。

| 二轉職業 | 專精 0 | 專精 1 | 專精 2 |
| --- | --- | --- | --- |
| 騎士 | brandish_spear (pr_brandishspear) | pierce (kn_pierce) | auto_counter (kn_autocounter) |
| 十字軍 | spear_quicken (cr_spearquicken) | holy_cross (cr_holycross) | shield_boomerang (cr_shieldboomerang) |
| 巫師 | meteor_storm (wz_meteor) | frost_nova (wz_frostnova) | jupitel_thunder (wz_jupitel) |
| 賢者 | volcano (sa_volcano) | earth_spike (wz_earthspike) | hindsight (sa_autospell) |
| 獵人 | blitz_beat (ht_blitzbeat) | claymore_trap (ht_claymoretrap) | beast_strafing (ht_beastbane) |
| 吟遊詩人 | arrow_vulcan (cg_arrowvulcan) | lullaby (bd_lullaby) | drum_battlefield (bd_drumbattlefield) |
| 祭司 | sanctuary (pr_sanctuary) | benedictio (pr_benedictio) | impositio (pr_impositio) |
| 武僧 | call_spirits (mo_callspirits) | chain_combo (mo_chaincombo) | fury (mo_explosionspirits) |
| 刺客 | sonic_blow (as_sonicblow) | enchant_poison (as_enchantpoison) | cloaking (as_cloaking) |
| 流氓 | back_stab (rg_backstap) | divest_weapon (rg_stripweapon) | steal_coin (rg_stealcoin) |
| 鐵匠 | axe_tornado (nc_axetornado) | weapon_perfection (bs_weaponperfect) | greed (bs_greed) |
| 鍊金術師 | acid_terror (am_acidterror) | call_homunculus (am_callhomun) | potion_pitcher (am_potionpitcher) |
| 拳聖 | warmth_sun (sg_sun_warm) | full_moon_kick (sj_fullmoonkick) | falling_star (sj_fallingstar) |
| 悟靈士 | esma (sl_sma) | estun (sl_stun) | kaahi (sl_kaahi) |

## 2026-12-31 二轉各專精第二招（基準 6856469）

- 14 職共 42 招。下表為技能 ID、原有 client/assets/icons/ 內 PNG 檔名（省略副檔名）與 SHA-256 前 12 碼。逐張從 Pages 下載解碼，位元組與倉庫相同，大小及完整雜湊符合線上 sw.js。沿用既有來源與授權紀錄，沒有新增素材、造型或動畫。
- scripts/test-second-skill-effects.mjs 使用原版初始裝備及特效資料，固定種子，各模擬 15 秒。30 招核對該技能正傷害，9 招核對增益來源與數值（含隨機技能的一種結果），另測標記、睡眠及致盲弱化。未涵蓋所有隨機結果、精確平衡或畫面呈現。
- 城堡入口仍關閉，三、四轉未實作。沒有改動技能、獎勵或玩家資料。

| 二轉 | 專精 0 | 專精 1 | 專精 2 |
| --- | --- | --- | --- |
| knight | charge_attack (kn_chargeatk, 0e96db36a943) | spear_boomerang (kn_spearboomerang, 4264bfc749b7) | bowling_bash (kn_bowlingbash, 901c2916010a) |
| crusader | shield_charge (cr_shieldcharge, d441a9bfc2b8) | grand_cross (cr_grandcross, a842caebc47e) | auto_guard (cr_autoguard, 2b33ca271fc1) |
| wizard | fire_pillar (wz_firepillar, 30a69db9f7cf) | storm_gust (wz_stormgust, fc0877147492) | lord_of_vermilion (wz_vermilion, a09e73eda2d9) |
| sage | deluge (sa_deluge, c6d4a57bba01) | heavens_drive (wz_heavendrive, e412ce5cd60a) | abracadabra (sa_abracadabra, 85ef538ebf2f) |
| hunter | detecting (ht_detecting, 1ffd063f3ce8) | sandman (ht_sandman, 0a2655550ad1) | phantasmic_arrow (ht_phantasmic, 3d1a15dd3eb6) |
| bard | dissonance (ba_dissonance, eeb0bc093f7f) | lokis_veil (bd_rokisweil, 4b44035cb845) | siegfried (bd_siegfried, 26a625eb95c3) |
| priest | safety_wall (pr_safetywall, a8cf7f4c6ca1) | magnus_exorcismus (pr_magnus, bc199a106188) | magnificat (pr_magnificat, 8f5ed7380a85) |
| monk | finger_offensive (mo_fingeroffensive, 30b47d79691a) | combo_finish (mo_combofinish, 4b652376b0d1) | asura_strike (mo_extremityfist, edde1c1f71fe) |
| assassin | grimtooth (as_grimtooth, 18851c4ce059) | venom_dust (as_venomdust, a19161fa32d6) | venom_knife (as_venomknife, b21c3f59a099) |
| rogue | raid (rg_raid, ebbfd27be286) | intimidate (rg_intimidate, 4bbdc0fb88e3) | graffiti (rg_graffiti, 843b3a926709) |
| blacksmith | axe_boomerang (nc_axeboomerang, 13977b6a4879) | rush_quake (mt_rush_quake, f9f67825ec5c) | ore_discovery (bs_findingore, 1fc4d79011a5) |
| alchemist | demonstration (am_demonstration, 653fbc95e0a2) | summon_flora (am_cannibalize, a74b8e87b3b3) | chemical_protection (am_cp_armor, c1a0bebf4bfc) |
| star_gladiator | solar_burst (sj_solarburst, 9234d9509fd5) | new_moon_kick (sj_newmoonkick, a3299884a207) | union (sg_fusion, 684980a8dd32) |
| soul_linker | estin (sl_stin, 5c2a4a9528d0) | kaizel (sl_kaizel, f263d8ccb820) | kaupe (sl_kaupe, 6711916430bc) |

## 2026-12-31 — 二轉缺少 STR 特效時的戰鬥（基準 538c6a3）

- 在沒有 STR 與特效貼圖資料的固定種子模擬中，42 招專精第二招有 5 招因 addFx 讀取 null.view 中止。十字軍 grand_cross、auto_guard，祭司 safety_wall，拳聖 union，悟靈士 kaizel。修正後用相同條件重跑，42 招皆通過。另以原有特效資料跑 42 招皆通過。
- 玩家端及模擬端只略過未建立的特效，不修改技能、裝備、收益或存檔。測試確認傷害或增益等效果，沒有驗證所有動畫畫面或任意檔案損壞。沿用原有素材，無新增及授權變更。城堡入口仍關閉，三、四轉尚未實作。

## 2026-12-31 — 城堡及沉船劇情戰報核對（基準 cd74683）

- 14 個二轉分支及 9 個沉船職業各測男女兩種角色。原版 Iw 累積一般及菁英怪經驗，Rw 處理升級與轉職。核對過場首領成就、一般擊殺、失敗及舊帳號歷史。原版要求通關至少一次實際擊殺，零擊殺勝利仍拒絕。
- 新流程僅在隔離測試中使用。下一步驗證原版介面如何提供獨立戰報與勝負資料，再整合至單機結算。城堡與沉船補發入口維持關閉。技能、平衡、造型、素材和授權清單無變動，三轉與四轉尚未實作。

## 2026-12-31 — 原版結局與單機戰報（基準 218d209）

- 女劍士在沉船取得力量之擊刺長劍，在城堡選為騎士並取得靈巧之普隆德拉卷軸。兩個獨立測試都由原版結局記錄首領，另有一次普通怪擊殺。隔離驗證器各接受一件獎勵，拒絕四種戰報竄改及重複結算。
- 加速過場、略過劇情 3D 繪製，以卡片原有處理函式選取，排除隱藏副本。未驗收完整戰鬥、一般滑鼠操作、斷線重登或正式寫入。完整繪製沉船曾出現 Three.js 包圍球半徑 NaN 警告，需定位。城堡與沉船補發未開放。
- 14 個二轉職業規則、42 招後續技能戰鬥效果通過。沒有調整平衡、素材或授權，三轉及四轉仍待實作。部署結果待核對。

## 2027-01-01 — 沉船與城堡結局寫入測試（基準 6d24d00）

- 女劍士測試角色在沉船獲得力量之擊刺長劍，在城堡轉為騎士並獲得幸運之普隆德拉卷軸。各用原版結算請求送至獨立測試庫。寫入前模擬失敗、重開資料庫、重試及重登後，各留下 1 筆結算與 1 件獎勵。核對轉職前完整備份、介面回覆及重複請求拒絕結果。
- 兩關原先因開局後的一般自動存檔發生版本衝突。測試改在開局前等待原版存檔完成。正式入口仍關閉，尚待驗證戰鬥中其他存檔、完整重啟與 3D 繪製。沿用加速過場，未使用玩家存檔。
- 14 個二轉職業、1,050 個天賦節點及圖示、42 招後續戰鬥效果通過既有檢查。三轉與四轉待實作。沒有新增素材、變更授權、調整職業數值或開放補發。

## 2027-01-01 — 自動存檔衝突後跨分頁重試（基準 3357829）

- 沉船與城堡各一組測試。一般存檔先寫入後，拒絕過期結算及強改版本的請求。另一分頁重新登入並確認取消舊戰局，再以新戰局結算。核對額外成就欄位、一般戰局、單次獎勵及城堡轉職前備份。
- 線上清單有 9,443 筆。二轉 14 職共 1,050 個天賦節點對應 1,037 條圖示路徑，皆在清單內。各職抽查一張技能圖示，14 張的 SHA-256 皆符合。未逐張驗證畫面。無新增素材、職業、技能或平衡變更。
- 此為隔離測試，未開放劇情入口或補發。三、四轉尚未實作。下一步驗證原版介面進行中的存檔請求及中斷復原，追查沉船 3D 繪製警告。

## 2027-01-01 — 結算前關頁及二轉動作檢查（基準 0be2f8f）

- 沉船與城堡的測試分頁在寫入前關閉。新分頁無原戰報時保留完整資料，確認取消後重新挑戰，拒絕錯場戰報。保留初始物品，各新增一件獎勵，劍士轉騎士前的完整備份一致。僅供測試，尚未開放正式劇情。
- 從 Pages 下載二轉 14 職男女共 28 組身體 JSON、圖集與調色盤，84 檔 SHA-256 符合線上清單。圖片可解碼、5,986 個影格未越界。站立、行走、攻擊、施法、受傷與死亡各有八方向資料，共 5,816 筆引用均指向有效影格。未實測每個動作播放或裝備疊圖。未新增或替換素材，來源與授權沿用原紀錄。
- 未調整職業能力或新增技能，三轉、四轉待開發。下一步測試實際戰鬥中自動存檔及沉船繪製問題。

## 2027-01-01 — 原版劇情介面與瀏覽器結算核對（基準 de5e8da）

- 隔離測試以劍士進入沉船與城堡，城堡選騎士。開場以程式擊殺一隻敵人，模擬 pagehide 並等候原版定時檢查。兩關都沒有中途寫入，結局各送出一次完整存檔。模擬寫入前失敗、重試與重新登入。兩次結算皆與 Node 結果一致，保留轉職前備份並拒絕重複領獎。未開放正式轉職。
- 二轉 14 職、42 組專精、1,050 個節點與圖示、84 次技能建構及舊巫師結算通過。未新增技能、職業、數值或美術。三轉與四轉待開發。
- 重建 9,443 筆清單與線上版本完全一致。抽查 Pages 的 drake、high_orc 圖集與 JSON 共 4 檔、drake 音效 3 檔均與倉庫及清單一致，另驗證主程式與規則檔。沿用既有來源與授權紀錄。尚未驗證完整 3D 及自由戰鬥中改動設定的存檔行為。

## 2027-01-01 — 沉船及王座廳牆面（基準 14ebfed）

- 沿用倉庫 client/assets/maps 原版素材及既有授權標示。stage-pages.py 比對來源 SHA-256 後，僅從部署副本排除沉船末端 679 筆異常牆面與王座廳第 178 筆異常牆面。未修改來源、碰撞、地板、角色或裝備。若上游更新檔案，舊版修正不會套用。
- 部署候選 assets/maps/sunken/walls.bin 為 223,040 位元組，SHA-256 6b28aa2801fd143af651b69bfdfdd5f7ee0ed5d516053cacea441fbcac8a8e43。assets/maps/prt_throne/walls.bin 為 50,480 位元組，SHA-256 3cf515a088f86d125ecdde7d337d8ecb615e801b6d879c2dafa71e36ab43e7bc。9,443 筆中只有這兩檔變動。待查上線結果。
- 兩關開啟 3D 加速結算未再出現無效座標警告。無新增職業、技能或平衡變更。二轉仍未正式開放城堡流程，三轉與四轉待開發。

## 2027-01-01 — 離線素材與劇情設定（基準 9247eb5）

- Pages 已部署上輪兩張地圖的牆面修正，線上兩檔及清單雜湊相符。新增 tests/audit-pages-assets.py，核對本機部署目錄、離線清單、Service Worker 及 admin/talents.json。9,443 檔共 276,844,584 位元組，23 個職業與 1,494 個天賦節點共引用 1,406 個不同圖示路徑。保留原始來源及授權資訊，未新增或移除素材。
- 二轉 14 職既有規則和 42 組後續技能效果測試通過。城堡完整開場、選牌、守城到轉職仍待測。三轉、四轉待開發。未調整技能或職業強度。
- 隔離測試以劍士在沉船探索及城堡單次遭遇中開啟傷害數字，城堡完成兩次升級選牌、選擇騎士和獎勵。兩關測試皆無中途寫入，結算重試及再登入通過。採腳本擊殺和加速結局，未開放正式劇情。

## 2027-01-01 — 角色動畫離線引用（基準 7d701dc）

- tests/audit-pages-assets.py 從 admin/talents.json 及 assets/manifest.json 檢查一轉 9 職、二轉 14 職的男女身體 46 組及頭部 147 組。檢查圖集、調色盤、影格範圍及動畫引用。站立、移動、攻擊、施法、受傷、死亡均要求八個方向且各方向非空。32,761 個影格與 88,000 筆動畫引用通過。這次讀取 PNG 標頭，未逐一播放。
- 保留既有來源與授權紀錄，未更動素材或平衡。9,443 檔、276,844,584 位元組的離線清單與線上一致。本機 7 組負例全數攔截。二轉 14 職與 42 組專精後續技能測試通過。三、四轉仍待實作。
- 城堡劍士兩次走過婚禮、十次選牌與五件道具領取。首次自然擊殺後加速到結局，選騎士並驗證備份。另一次原地戰敗，未轉職、未發獎、未覆蓋裝備。兩者皆通過中斷重試與再登入。完整 90 秒防守尚未驗證，轉職仍限隔離測試。

## 2027-01-01 — 裝備與精靈圖集（基準 b48130b）

- 沿用 client/assets/manifest.json 的來源與授權，未新增媒體。離線清單 9,443 檔，本機逐檔核對 SHA-256。線上清單、快取程式及爬蟲設定一致，另抽查素材目錄、女性 2201 頭飾、女性劍士單手劍、高等獸人與手推車 0 號的圖集及資料，共 9 檔相符。
- tests/audit-pages-assets.py 新增 979 組裝備、5 組手推車與 253 組精靈，共 92,947 影格及 287,422 筆可見引用。另辨識 244,121 筆裝備隱藏指令。男女裝備均須有對應表，吟遊詩人男女武器編號可以不同。既有 193 組角色檢查仍通過。
- 另核對素材目錄中 494 筆物品、110 張卡片、1,512 個圖示、366 個音效、13 首背景音樂、19 張地圖、43 個特效及 52 個特效材質的入口路徑。未逐項播放或核對地圖和特效全部內層引用。15 組缺漏或損壞測試均攔截。
- 二轉 14 職、42 組專精後續技能測試通過。三轉及四轉尚未實作。未調整職業平衡或新增技能。
- 隔離城堡劍士以合法防禦配點完成 90 秒守城、251 擊殺、開場後再升 5 級至 16 級，遊戲自行觸發高等獸人劇情。選擇騎士及幸運之普隆德拉卷軸，結算中斷重試及再登入通過。測試加快過場並減少渲染。正式版未開放轉職，仍需驗證其他配點與移動戰敗結算。

## 2027-01-01 — 還原預覽與離線入口（基準 fcc7be5）

- 新增還原前的穿戴、缺件、精煉與卡普拉點數警告。同款物品以個別識別碼比對。未改動存檔或職業數值。未涵蓋卡片插槽、附魔與所有未知欄位的差異提示。
- 一轉 9 職男女、二轉 14 職與 42 組專精後續效果測試通過。三、四轉仍未實作，未知職業資料的備份保留測試不代表可玩。
- 既有素材來源及授權清單沿用。候選版 9,443 檔逐檔驗證，角色、裝備、手推車與精靈共 1,430 組圖集通過。與前版線上清單相比只有備份管理程式變更，沒有新增或替換媒體。離線實測可讀新版備份管理程式。
- 隔離城堡測試採用劍士 STR 90、VIT 20、未配天賦。移動守城後自然戰敗，49.45 秒、53 擊殺，完成開場後另選 3 次升級。未獲通關獎勵或轉職，裝備、天賦、外觀及倉庫保留，寫入失敗重試與再登入通過。正式站未開放城堡。接續驗證進場前換裝。

## 2027-01-01 — 城堡戰前換裝與備份比對（基準 d3cfd2b）

- 城鎮角色面板換上同款另一把 +3 武器，確認已寫入 IndexedDB 並沿用至隔離城堡。加速單次擊殺結局選騎士及敏捷之普隆德拉卷軸。另一次經十次選牌、五件劇情道具後原地戰敗，10.57 秒、2 擊殺，未轉職或領獎。兩次均核對穿戴、原有物品、寫入中斷重試及重新登入。尚未搭配換裝跑完 90 秒防守，正式站仍未開放。
- 一轉 9 職男女、二轉 14 職與 42 組專精後續技能測試通過。三、四轉仍待實作。未變更平衡、技能或裝備能力。
- 還原前依相同物品識別碼提示插卡、寶石及附加屬性差異。保留既有素材與來源授權紀錄。候選版 9,443 檔共 276,848,021 位元組，1,430 組圖集通過，僅備份管理程式異動。沒有新增或替換媒體。
- 既有技能模擬共 480 項通過，涵蓋 69 組配點、199 種技能及 14 關。另跑 828 組全套裝備的重新載入與施放測試，涵蓋 306 種裝備與 119 種卡片定義。此為規則測試，未逐項驗證畫面。

## 2027-01-01 — 換裝後完整守城（基準 c18be29）

- 正式站已驗證備份管理程式與離線清單。隔離城堡劍士換上 +3 武器後完成一次 90 秒守城，332 擊殺、另升 7 級，轉職騎士並選擇幸運之普隆德拉卷軸。另一次 89.23 秒戰敗、286 擊殺。兩次均通過裝備、結算重試與重新登入核對。
- 另三場選牌逾時，待釐清。神祇技能選擇僅通過模擬判定，仍需實機驗證。未開放劇情，未變動職業、素材或數值。三、四轉尚未實作。

## 2027-01-01 — 守城神祇選牌與轉職裝備（基準 99ac994）

- 隔離劍士換上 +3 起始武器，自然守城 90.017 秒、306 擊殺。20 級選完普通牌後出現六張神祇牌，確認選中霸體，最終 22 級，轉職騎士並取得靈巧之普隆德拉卷軸。測試依牌數等待並檢查選中動畫。尚無法確定先前所有逾時的原因。
- 另一場加速單次擊殺，換裝 +3 武器 1104，確認卡片順序 4019、4017、力量寶石與 DEX 附加屬性在轉職、寫入中斷重試及重新登入後保留。尚待以此裝備跑完整守城。兩場均為隔離測試，正式站未開放劇情。
- 一轉 9 職男女與二轉 14 職、42 組專精後續技能回歸通過。三、四轉未實作。未更動職業平衡、存檔格式、正式程式及素材。9,443 檔本機校驗通過，正式站離線清單與服務工作程式均與本機建置一致。

## 2027-01-01 — 天賦還原警示與十字軍（基準 6b7a3d9）

- 備份預覽逐角比對專精與天賦節點，涵蓋繼承自一轉的天賦。專精編號 0、同總點數重新分配、缺少整棵天賦樹、未知格式、升級及鍵值換序均以模擬存檔檢查。沒有更改寫入邏輯或職業數值。
- 隔離城堡測試使用女劍士從城鎮換裝 +3 武器 1104，經加速單次擊殺轉職十字軍，選擇敏捷之普隆德拉卷軸。寫入中斷、重試、重登後核對卡片 4019、4017 順序、力量寶石與 DEX 附加屬性。未開放正式劇情。
- 一轉 9 職男女、二轉 14 職 42 組專精後續效果通過既有測試。三、四轉尚未實作。沿用既有素材，未新增美術與音樂。9,443 檔與 1,430 組圖集通過本機校驗，離線清單僅備份管理程式變更。
- 同武器完整守城另測 90.017 秒、302 擊殺、升至 19 級，轉十字軍並取得幸運之普隆德拉卷軸。戰敗另測 12.717 秒、6 擊殺，無通關、轉職或獎勵。兩者均保留裝備與鑲嵌順序，通過結算重試與重新登入檢查。測試加速對話並降低劇情渲染，未強制擊殺。

## 2027-01-01　魔法師兩條二轉路線（基準 de53df4）

- 在隔離瀏覽器使用女性魔法師測試存檔，分別經原版城堡結局選擇巫師、賢者。兩場各以一次腳本擊殺加速，沒有測完整守城。結算寫入中斷後重試、重新登入及重播防護通過。
- 以本機 API 分配職業等級 1 的首點，確認超出上限會被拒絕，合法配點重送不會重複扣點。再次登入後在原生 Worker 測試場模擬 900 幀。巫師隕石術施放 1 次，傷害紀錄合計 393。賢者地震術施放 2 次，傷害紀錄合計 54。這是兩項既有技能的功能檢查，未測天賦點選介面與特效渲染，不用來判定強弱。
- 還原預覽依角色 ID 比對通關與 MVP 擊敗紀錄。未改寫角色資料、數值、存檔格式或正式版城堡入口。三、四轉未實作。無新素材。原有隕石術圖示與正式站相同。9,443 檔及 1,430 組圖集在候選版通過檢查。
