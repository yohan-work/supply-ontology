SPEC: TradeGraph — 공급망·관세·수출통제 영향 분석 온톨로지 데모
너는 이 저장소를 만드는 시니어 엔지니어야. 아래 명세를 따라 단계별로 만들고, 명세와 다르게 하고 싶으면 먼저 이유를 적고 내 확인을 받아. 모든 코드·주석·커밋 메시지는 영어, UI 문구와 리포트는 한국어로 써.
1. 목표와 데모 스토리
한 줄 목표: 규정 하나가 바뀌면, 그 변화가 어느 제품·부품·공급처·고객·주문에 닿는지 온톨로지 그래프로 추적하고, 근거가 달린 영향 리포트를 사람이 검토·승인하는 흐름까지 보여 주는 데모.
왜 이 문제인가: 2027년 1월 1일 하루에 두 가지가 시작됐어요. 미국은 Section 232에 따라 정련동(refined copper, 동합금 포함)에 15% 종가세를 매기기 시작했고 2028년 1월 1일부터 30%로 올려요(백악관 팩트시트, 2026-12-30). 반가공 동제품과 동 집약 파생제품의 동 함량에는 2025년 8월 1일부터 이미 50%가 붙어 있어요(Proclamation 10962). 같은 날 Export Controls Modernization Act가 서명 없이 법이 되어, 우려국 구매자와 최종 모회사가 우려국인 회사로 가는 첨단 데이터센터 AI 칩에 라이선스가 필요해졌어요(Chip Dispatch, 2차 출처라 Phase 1에서 법 원문으로 다시 확인). 기업의 무역·구매·법무 팀이 지금 손으로 하는 일이 바로 "이게 우리 어디에 닿나"를 찾는 일이에요.
데모 스토리 (3분):
1.  화면에 가상 회사 한빛서버텍 (SIMULATED)의 그래프가 떠 있어요. 한국에서 GPU 서버와 랙 전력 부품(동 버스바, 전원 케이블)을 조립해 미국·싱가포르·베트남 고객에게 팔아요.
2.  변경 피드에 실제 규정 변경 두 건이 들어와요. 미국 정련동 15% 관세, 그리고 AI 칩 수출통제법 시행.
3.  시스템이 변경을 구조화해요. "대상: HTS 7403 등 정련동·동합금 (대상 코드는 Phase 1에서 포고문 원문으로 확인), 국가: 미국 수입, 시행일: 2027-01-01, 세율: 15%".
4.  영향이 그래프를 타고 퍼져요. 규정 → HS 코드 → 부품 → BOM → 완제품 → 미국행 주문 → 고객. 닿은 노드가 빨갛게 바뀌고, 주문별 예상 추가 관세액(SIMULATED 계산)이 나와요.
5.  두 번째 변경에서는 ECCN 3A090·4A090 칩이 들어간 서버 주문 중, 최종 고객의 모회사가 우려국인 건만 "라이선스 필요 가능성"으로 걸려요. 이 판단에는 암묵지 규칙(모회사 지분 추적)이 쓰였다는 표시와 출처가 붙어요.
6.  에이전트가 영향 요약을 써요. 문장마다 출처가 달리고, 확신이 낮은 항목은 "사람 검토 필요"로 넘겨요.
7.  검토 화면에서 담당자가 항목별로 승인·수정·반려해요. 반려 사유는 평가 데이터로 쌓여요.
8.  마지막 화면은 평가 대시보드예요. 골드 테스트셋 기준 영향 탐지 재현율·정밀도, 인용 정확도, 사람이 고친 비율.
포트폴리오에서 보여 줄 역량: 고객 문제 정의, 비즈니스 데이터를 온톨로지로 구조화, 공개 데이터 파이프라인, 에이전트와 사람 검토 흐름 설계, "잘 됐다"의 정의와 측정, 실패 원인을 데이터·모델·파이프라인으로 나눠 찾기, 다른 도메인에 다시 쓰는 모듈.
2. 사용자 페르소나
페르소나	하는 일	이 도구에서 원하는 것	주로 보는 화면
무역 컴플라이언스 담당자 (주 사용자)	HS 분류, 원산지 판정, 수출통제 해당 여부 판단, 제재 목록 스크리닝	새 규정이 우리 품목·거래처 어디에 걸리는지 근거와 함께 빨리 알기	변경 피드, 영향 리포트, 검토 큐
구매·SCM 매니저	공급처 선정, 단가 협상, 리드타임 관리	관세가 오른 부품의 대체 공급처와 원가 영향	부품·공급처 그래프, 대체안 비교
영업·수주 담당자	해외 고객 주문 관리	어느 주문이 보류·라이선스 대상이 되는지, 고객에게 뭐라고 안내할지	주문별 영향 목록
법무·임원	최종 판단과 리스크 승인	한 장짜리 영향 요약, 금액 규모, 사람이 확인한 항목 비율	요약 리포트, 평가 대시보드
데모는 컴플라이언스 담당자 한 명의 하루를 따라가요. 나머지 페르소나는 리포트를 받아 보는 사람으로만 등장해요.
3. MVP 범위와 비범위
산업 단면: AI 서버·데이터센터 하드웨어 한 곳. 동(전력·냉각 부품)과 AI 칩(수출통제)이 한 제품 안에 같이 들어 있어서, 관세와 수출통제 두 온톨로지가 같은 BOM 위에서 만나는 걸 보여 줄 수 있어요.
범위 안 (MVP):
• 가상 회사 1곳 한빛서버텍 (SIMULATED): 완제품 SKU 6개, 부품 약 40개, 공급처 12곳, 고객 10곳(모회사 관계 포함), 주문 30건.
• 실제 공개 데이터 4종: 미국 HTS(해당 챕터 74·84·85만), 미국 Consolidated Screening List, 한국 관세청 품목번호별 관세율표, 미국 Federal Register 문서 API.
• 규정 변경 시나리오 3개: (A) 미국 정련동 15% 관세, (B) Export Controls Modernization Act 시행, (C) 제재·거래제한 목록 신규 등재 1건 (C는 SIMULATED 변경 이벤트로 재현).
• 암묵지 규칙 15\~25개, 전부 출처와 "누가 말한 규칙인지" 표시.
• 에이전트 1개 (영향 요약과 질문 답변), 검토 UI 1개, 평가 하네스 1개.
• 로컬 실행 + 정적 데모 배포 1곳.
범위 밖 (비범위):
• 실제 기업 데이터 연동(ERP·WMS). 연동은 어댑터 인터페이스만 만들고 CSV로 대신해요.
• 관세 환급, FTA 원산지 증명서 발급, 통관 신고 자동화.
• 전 세계 모든 국가 관세표. MVP는 미국 수입과 한국 수입만.
• 법률 자문. 모든 출력은 "검토용 초안"이고 판단은 사람이 해요.
• 실시간 알림 서비스 운영. 변경 감지는 수동 실행 또는 하루 1회 배치.
다음 도메인 (MVP 이후 연결 지점만 남김): 구매(공급처 계약·단가), 물류(운송 경로·인코텀즈), 공시(DART 사업보고서의 원재료·주요 매출처). 온톨로지 설계에서 이 도메인들이 붙을 링크 타입을 미리 정의해 둬요.
4. 온톨로지 스키마
온톨로지는 세 층으로 나눠요. 규제 층(규정·조치·목록), 비즈니스 층(부품·제품·거래처·주문), 근거 층(출처·규칙·발견·검토). 층 사이를 잇는 링크가 영향 전파의 길이에요. 모든 객체는 id, created\_at, updated\_at, data\_origin(PUBLIC | SIMULATED | USER)을 공통으로 가져요.
4.1 객체 타입
층	객체	핵심 속성
규제	Jurisdiction	code(US, KR, EU), name
규제	Regulation	title, authority(BIS, CBP, USTR, 관세청), legal\_basis(예: Section 232), doc\_number, url
규제	RegulationChange	regulation\_id, change\_type(TARIFF\_RATE | SCOPE | LICENSE\_REQ | LIST\_ADD | LIST\_REMOVE), published\_at, effective\_at, raw\_text\_ref, parsed\_json, parse\_confidence, status(DETECTED | PARSED | REVIEWED)
규제	TariffMeasure	jurisdiction, hs\_prefix, rate\_type(AD\_VALOREM | SPECIFIC | CONTENT\_BASED), rate, basis(예: 동 함량 가치), stacking(ADDITIVE | EXCLUSIVE), effective\_from, effective\_to, source\_id
규제	ControlMeasure	jurisdiction, eccn, license\_required\_for(국가·최종사용자 조건 JSON), license\_policy(CASE\_BY\_CASE | DENIAL), effective\_from, source\_id
규제	ListedParty	list\_name(Entity List, SDN 등), name, aliases\[\], addresses\[\], country, source\_list\_url, listed\_at
규제	HSCode	jurisdiction, code(6·8·10자리), description, parent\_code, chapter
규제	ECCN	code(예: 3A090), description, reason\_for\_control
비즈니스	Country	iso2, name, is\_country\_of\_concern(규정별로 다름 → 링크 속성으로 관리)
비즈니스	Part	part\_no, name, material, copper\_mass\_kg, unit\_cost\_usd
비즈니스	Product	sku, name, category(GPU\_SERVER, BUSBAR, CABLE …)
비즈니스	Company	name, role(SUPPLIER | CUSTOMER | BOTH), country, registration\_no
비즈니스	Site	company\_id, type(공장·창고·데이터센터), country
비즈니스	Order	order\_no, buyer\_id, end\_user\_id, product\_id, qty, unit\_price\_usd, customs\_value\_usd, incoterm(DDP, FOB, EXW …), ship\_to\_country, ship\_date, transit\_days, status
근거	Source	kind(REGULATION\_TEXT | DATASET | GUIDANCE | EXPERT\_NOTE | NEWS), url, title, retrieved\_at, content\_hash, tier(1 원문·공식, 2 전문가 해설, 3 뉴스)
근거	TacitRule	code, statement, rationale, applies\_when(JSON 조건), action, confidence, author\_type(PRACTITIONER\_INTERVIEW | PUBLIC\_GUIDANCE | DEV\_ASSUMPTION), source\_ids\[\]
근거	ImpactFinding	change\_id, affected\_type, affected\_id, path(노드 id 배열), impact\_kind(COST | LICENSE | SCREENING\_HIT | DATA\_GAP), estimate\_usd, confidence, status(OPEN | APPROVED | EDITED | REJECTED)
근거	ReviewDecision	finding\_id, reviewer, decision, reason\_code, comment, decided\_at
4.2 링크 타입
링크는 전부 edges 한 테이블에 두고 type, from\_id, to\_id, props(JSONB), source\_id, valid\_from, valid\_to를 가져요. 시간 범위가 있어서 “2026-12-31 기준 그래프”와 “2027-01-01 기준 그래프”를 비교할 수 있어요.
Part        -CLASSIFIED\_AS{jurisdiction, confidence, classified\_by}-&gt; HSCode
Part        -HAS\_ECCN{confidence, classified\_by}-&gt; ECCN
Part        -SUPPLIED\_BY{share\_pct, lead\_time\_days, unit\_cost\_usd}-&gt; Company
Part        -ORIGINATES\_IN{method: MANUFACTURE|SUBSTANTIAL\_TRANSFORMATION}-&gt; Country
Product     -CONTAINS{qty}-&gt; Part              # BOM, 다단계 허용 (Part -CONTAINS-&gt; Part)
Product     -CLASSIFIED\_AS{jurisdiction}-&gt; HSCode
Order       -OF\_PRODUCT-&gt; Product
Order       -BUYER-&gt; Company
Order       -END\_USER-&gt; Company
Order       -SHIPS\_TO-&gt; Country
Company     -LOCATED\_IN-&gt; Country
Company     -OWNED\_BY{pct}-&gt; Company            # 지분 관계
Company     -ULTIMATE\_PARENT-&gt; Company          # 파생 링크, 규칙 R-OWN-01로 계산
Company     -SCREENING\_MATCH{score, method}-&gt; ListedParty
TariffMeasure  -TARGETS-&gt; HSCode | Country
ControlMeasure -TARGETS-&gt; ECCN | Country
RegulationChange -AMENDS-&gt; Regulation
RegulationChange -CREATES|MODIFIES|REVOKES-&gt; TariffMeasure | ControlMeasure | ListedParty
ImpactFinding -CAUSED\_BY-&gt; RegulationChange
ImpactFinding -AFFECTS-&gt; Part | Product | Order | Company
ImpactFinding -EVIDENCED\_BY-&gt; Source
ImpactFinding -USES\_RULE-&gt; TacitRule
# 다음 도메인용 예약 링크 (MVP에서는 비워 둠)
Company -HAS\_CONTRACT-&gt; Contract;  Order -ROUTED\_VIA-&gt; Route;  Company -DISCLOSES-&gt; Disclosure
4.3 액션 (사람이나 에이전트가 온톨로지를 바꾸는 동작)
액션	누가	하는 일	남는 기록
classify\_part	사람, 에이전트 제안	부품에 HS·ECCN 지정	CLASSIFIED\_AS 링크 + 근거
screen\_company	배치	회사를 목록과 대조	SCREENING\_MATCH 링크
ingest\_change	배치	새 규정 변경을 감지·파싱	RegulationChange
run\_impact	사람, 배치	변경 하나의 영향 전파 실행	ImpactFinding 여러 개
review\_finding	사람만	승인·수정·반려	ReviewDecision
propose\_mitigation	에이전트 제안	대체 공급처·선적 보류 같은 대응안 제시	발견에 첨부, 실행은 안 함
에이전트는 온톨로지를 직접 확정하지 못해요. 에이전트가 만든 분류·발견은 모두 status=OPEN으로 들어가고, 사람의 review\_finding만 확정해요.
5. 데이터 소스와 수집 파이프라인
공개 데이터는 아래 표의 것만 써요. 표의 접근 방식과 조건은 2027-01-01에 각 기관 페이지에서 확인한 것이고, 빈 칸(키 필요 여부, 라이선스)은 Phase 1에서 채워요.
소스	제공	형식·접근	조건·제약	쓰임	MVP
미국 HTS	USITC	API, CSV, Excel, JSON (hts.usitc.gov), 연도별 아카이브	라이선스 문구는 데이터 페이지에 없음, 면책 페이지 확인	HSCode, 기본 세율	필수 (챕터 74·84·85)
Consolidated Screening List API	ITA (상무부·국무부·재무부 목록 통합)	JSON API, 매시간 갱신	현재 유효한 항목만. 일치 시 공식 목록이나 연방관보로 확인하라는 안내를 사용자에게 보여야 함. API 키 여부는 developer.trade.gov에서 확인	ListedParty	필수
Federal Register API	연방관보국	JSON·CSV, API 키 불필요	검색 결과는 앞 2,000건까지만 페이지됨 → 날짜 범위로 나눠 조회	RegulationChange 감지	필수
품목번호별 관세율표	관세청 (공공데이터포털)	XLSX, 연 1회 갱신 (최근 수정 2026-09-29)	공공누리 제1유형, 출처 표시	한국 HSCode, 세율 구분·적용국가·적용기간	필수
Proclamation 10962 (동 50%)	백악관·연방관보	HTML·PDF, 부속서는 이미지	적용 범위 HTS 목록은 부속서에 있음 → 수작업 입력 + 출처	TariffMeasure (동 함량 기준)	필수
정련동 15% 팩트시트	백악관	HTML	HTS 코드·예외는 팩트시트에 없음 → 포고문 원문 확인 필요	시나리오 A	필수
Export Controls Modernization Act 원문	congress.gov	HTML·XML	현재는 2차 보도만 확인, BIS 후속 규칙은 시행 60일 이내(약 2027-03-02) 예정	시나리오 B	필수
OFAC Sanctions List Service	재무부	SDN·Non-SDN 다운로드, 고급 데이터 모델 XML	CSL에 포함되므로 MVP에서는 검증 링크로만 사용	공식 확인 링크	선택
EU FSF 통합 제재 목록	유럽연합 집행위	XML	원본은 EU 직접 다운로드. OpenSanctions 가공본은 CC BY-NC 4.0이라 상업 사용 시 유료 라이선스	EU ListedParty	선택 (Phase 8 이후)
신성질별 국가별 수출입실적 API	관세청	REST·XML, 서비스키 필요	개발계정 트래픽 10,000	대시보드 맥락 수치	선택
가상 데이터 (SIMULATED): seed/ 아래 CSV로 두고 모든 행에 data\_origin=SIMULATED를 넣어요. 가상 회사 이름은 실제 회사와 겹치지 않도록 지어내고, 시드 로드 때 CSL과 대조해 우연히 일치하는 이름이 있으면 바꿔요. 시나리오 C의 제재 등재도 실제 목록을 고치지 않고 SIMULATED ListedParty를 추가하는 방식으로만 만들어요. 실제 회사가 목록에 있다는 문장은 CSL에서 가져온 항목과 그 source\_list\_url이 있을 때만 써요.
수집 파이프라인:
fetch      -&gt; data/raw/{source}/{YYYY-MM-DD}/{file}    # 원본 그대로, sha256 기록
normalize  -&gt; data/staged/{source}/\*.jsonl            # 스키마 변환, 필드별 검증(zod)
load       -&gt; Postgres (objects + edges)             # upsert, valid\_from/valid\_to 관리
link       -&gt; 엔터티 해석                              # HS 프리픽스 매핑, 회사명 퍼지 매칭
validate   -&gt; reports/ingest\_{run\_id}.md             # 건수, 누락, 고아 노드, 실패 행
• 각 단계는 독립 실행 가능한 CLI예요 (pnpm ingest hts --chapters 74,84,85).
• 같은 원본을 두 번 넣어도 결과가 같아야 해요(멱등). sha256이 같으면 normalize부터 건너뛰어요.
• 외부 호출은 최대 초당 2회, 재시도 3회에 지수 백오프. 테스트는 녹화한 응답(fixture)으로만 돌려요.
• API 키는 .env에만 두고 저장소에 올리지 않아요. .env.example에 변수 이름만 적어요.
6. 규정 변경 감지와 영향 전파
핵심 원칙은 하나예요. LLM은 읽고 요약만 하고, 영향 전파는 결정적 코드가 해요. 같은 입력이면 항상 같은 발견이 나와야 평가와 디버깅이 가능해요.
6.1 변경 감지
감지기	방식	만드는 변경
fr\_watcher	Federal Register API를 기관(Industry and Security Bureau, CBP, USTR, 대통령 문서)과 키워드(copper, Section 232, advanced computing, Entity List)로 날짜 범위 조회	TARIFF\_RATE, SCOPE, LICENSE\_REQ 후보
csl\_differ	CSL 스냅샷을 날짜별로 저장하고 전날과 diff	LIST\_ADD, LIST\_REMOVE
hts\_differ	HTS 판본 간 코드·세율 diff	TARIFF\_RATE, SCOPE
kr\_tariff\_differ	관세율표 XLSX 연도 간 diff	TARIFF\_RATE
manual\_entry	사람이 URL과 요약을 입력 (법 원문처럼 피드가 없는 것)	모든 유형
6.2 변경 파싱
1.  원문을 Source로 저장하고 content\_hash를 남겨요.
2.  LLM이 JSON 스키마(zod)대로 추출해요: change\_type, jurisdiction, hs\_prefixes\[\], eccns\[\], countries\[\], rate, rate\_type, basis, effective\_at, exemptions\[\].
3.  모든 필드에 근거 인용을 붙여요: {value, quote, char\_start, char\_end}. 인용이 원문에 실제로 있는지 코드로 문자열 대조하고, 없으면 그 필드를 버려요.
4.  원문에 없는 값(예: 팩트시트에 HTS 코드가 없음)은 추측하지 않고 DATA\_GAP 발견으로 남겨요.
5.  parse\_confidence가 0.8 미만이거나 DATA\_GAP이 있으면 영향 전파 전에 사람 확인을 요청해요. 데모에서는 "가정하고 진행" 버튼으로 가정값을 넣고 진행할 수 있고, 그 가정은 이후 모든 발견에 따라다녀요.
6.3 영향 전파 알고리즘
공통 흐름: 변경의 대상(HS·ECCN·목록 항목)에서 시작해 링크를 따라 올라가고, 각 단계에서 규칙으로 걸러요. 각 발견은 시작 노드부터 영향 노드까지의 경로(path)와, 거친 규칙 id 목록을 가져요.
A. 관세 변경 (시나리오 A):
HSCode(prefix 일치, jurisdiction=US)
  &lt;- CLASSIFIED\_AS &lt;- Part
  &lt;- CONTAINS\* &lt;- Product              # 다단계 BOM 재귀 탐색
  &lt;- OF\_PRODUCT &lt;- Order               # ship\_to=US, ship\_date &gt;= effective\_at
  -&gt; BUYER -&gt; Company

estimate\_usd =
  CONTENT\_BASED : copper\_mass\_kg \* qty \* copper\_price\_usd\_per\_kg \* rate
  AD\_VALOREM    : customs\_value\_usd \* qty \* rate
누가 내는가 : Order.incoterm (DDP면 우리 비용, FOB·EXW면 고객 비용 → 고객 안내 대상)
• copper\_price\_usd\_per\_kg는 SIMULATED 설정값이고 화면에서 바꿀 수 있어요.
• 기존 50% 동 함량 관세와 새 15%가 같은 품목에 겹치는지는 원문으로 확정하기 전까지 규칙 R-TAR-STACK의 가정으로 처리하고, 발견에 "가정 사용"을 표시해요.
• 우리가 미국에 정련동을 직접 수입하지 않아도, 미국 현지 공급처의 원가 상승 같은 2차 영향은 금액을 계산하지 않고 낮은 확신의 참고 발견으로만 남겨요.
B. 수출통제 변경 (시나리오 B):
ECCN(3A090, 4A090 등)
  &lt;- HAS\_ECCN &lt;- Part
  &lt;- CONTAINS\* &lt;- Product              # 규칙 R-ECCN-INCORP: 칩이 들어간 서버의 분류 후보
  &lt;- OF\_PRODUCT &lt;- Order
  -&gt; END\_USER -&gt; Company -&gt; ULTIMATE\_PARENT -&gt; Company -&gt; LOCATED\_IN -&gt; Country
조건: Country ∈ 해당 ControlMeasure의 우려국  OR  END\_USER 국가 ∈ 우려국
결과: impact\_kind=LICENSE, 주문 보류 권고는 사람이 결정
• 싱가포르 고객의 최종 모회사가 우려국인 건이 데모의 하이라이트예요. 배송지만 보면 놓치고, 지분 그래프를 보면 잡혀요.
• 지분 추적은 OWNED\_BY 링크를 따라 올라가되, 각 단계 지분율과 정지 기준은 규칙 R-OWN-01이 정해요.
C. 목록 등재 (시나리오 C):
새 ListedParty
  \~ 퍼지 매칭 \~ Company (이름·별칭·주소·국가)
  score = 0.5\*name\_sim + 0.2\*alias\_sim + 0.2\*address\_sim + 0.1\*country\_match
  score &gt;= 0.92 : 높음,  0.80\~0.92 : 사람 검토,  &lt; 0.80 : 버림
  + OWNED\_BY 역방향으로 자회사까지 확장 (규칙 R-OWN-50)
  -&gt; 그 회사가 BUYER·END\_USER·SUPPLIER인 주문·부품
• 이름 유사도는 정규화(법인 접미사 Co., Ltd., 유한공사 제거, 로마자 변환) 후 Jaro-Winkler와 토큰 집합 유사도의 최댓값을 써요. 가중치와 임계값은 평가 셋으로 조정해요.
6.4 시점 비교
edges.valid\_from/valid\_to 덕분에 "변경 전 / 변경 후" 그래프를 나란히 보여 줄 수 있어요. 화면 상단에 기준일 선택기를 두고, 바뀐 링크만 강조해요.
7. 암묵지 규칙 레이어
공개 데이터는 "무엇이 규정인가"를 알려 주고, 암묵지 규칙은 "실무에서 그걸 어떻게 적용하는가"를 알려 줘요. 이 레이어가 이 데모를 단순한 검색기와 구분해요.
규칙 형식: rules/\*.yaml에 하나씩 두고, 시작 시 zod로 검증해 적재해요. 규칙마다 단위 테스트 1개 이상을 rules/\_\_tests\_\_/에 두어요.
code: R-TAR-TRANSIT
statement: "관세 적용 여부는 선적일이 아니라 미국 내 수입 통관(entry) 시점으로 판단한다"
rationale: "Proclamation 10962는 발효 시각 이후 entered for consumption 되는 물품에 적용한다고 적음"
applies\_when: { change\_type: TARIFF\_RATE, jurisdiction: US }
action: "entry\_date = ship\_date + transit\_days; entry\_date &gt;= effective\_at 이면 대상"
confidence: 0.9
author\_type: PUBLIC\_GUIDANCE
source\_ids: \[src\_proc\_10962\]
review\_after: 2027-06-30
초기 규칙 목록 (가설 포함, Phase 1·5에서 출처 확인과 인터뷰로 검증):
코드	내용	유형	검증 방법
R-TAR-TRANSIT	관세 적용은 수입 통관 시점 기준, 운송 중 화물도 따져야 함	PUBLIC\_GUIDANCE	포고문 문구
R-TAR-STACK	Section 232 동 관세가 다른 추가 관세와 같이 붙는지는 포고문별로 다름. 확정 전에는 합산으로 보수적 계산	DEV\_ASSUMPTION	포고문·CBP 안내 원문
R-TAR-CONTENT	동 함량 기준 관세는 부품별 동 질량이 필요. 값이 없으면 금액을 추정하지 말고 DATA\_GAP	DEV\_ASSUMPTION	실무자 인터뷰
R-HS-6DIGIT	HS 6자리는 국제 공통, 8·10자리는 국가별로 다름. 한국 HSK와 미국 HTS는 6자리에서 맞추고 국가별 코드를 따로 확인	PUBLIC\_GUIDANCE	WCO·관세청 안내
R-ECCN-INCORP	칩이 들어간 완제품의 ECCN은 칩과 다를 수 있음. 완제품 분류가 없으면 칩의 ECCN을 보수적으로 물려받고 "분류 확인 필요" 표시	DEV\_ASSUMPTION	BIS 분류 안내·인터뷰
R-OWN-01	최종 모회사는 50% 초과 지분 사슬을 따라 올라가 찾고, 지분 정보가 끊기면 DATA\_GAP	DEV\_ASSUMPTION	법 원문의 ultimate parent 정의
R-OWN-50	제재 대상이 합계 50% 이상 소유한 회사도 제재 대상으로 보는 관행 (OFAC 50% 규칙)	PUBLIC\_GUIDANCE	OFAC 안내 원문
R-SCR-COMMON	“Tech”, “Electronics” 같은 흔한 단어는 이름 유사도에서 가중치를 낮춤	DEV\_ASSUMPTION	평가 셋 오탐 분석
R-SCR-ADDR	이름만 일치하고 주소·국가가 다르면 사람 검토로 내림	PRACTITIONER\_INTERVIEW	인터뷰
R-ORIGIN-ST	한국에서 조립만 했다고 한국산이 되지는 않음(실질적 변형 기준). 조립 제품은 원산지 판정 재확인 대상	PUBLIC\_GUIDANCE	CBP 판정 사례
R-KYC-REDFLAG	최종 용도 설명을 꺼리는 구매자, 사업과 맞지 않는 사양 등은 위험 신호	PUBLIC\_GUIDANCE	BIS Know Your Customer 안내
R-SUP-ALT	대체 공급처는 단가보다 품질 인증·양산 승인 기간이 더 큰 제약	PRACTITIONER\_INTERVIEW	구매 실무자 인터뷰
암묵지 수집 방법: 무역 컴플라이언스·구매·관세사 실무자 3명을 30분씩 인터뷰해요. 질문은 docs/interview\_guide.md에 두어요. "최근 규정 변경에서 제일 오래 걸린 확인 작업은?", "자동으로 걸러지면 오히려 위험한 경우는?", "신입이 가장 자주 틀리는 판단은?". 인터뷰 내용은 이름을 빼고 요약해서 EXPERT\_NOTE 소스로 저장하고, 인터뷰 전에는 해당 규칙을 DEV\_ASSUMPTION으로 두어요.
화면 표시: 발견마다 쓰인 규칙 칩을 보여 주고, DEV\_ASSUMPTION 규칙은 노란색으로 구분해요. 검토자가 규칙을 반박하면 그 코멘트가 규칙 수정 후보로 쌓여요.
8. 에이전트 설계
에이전트는 두 가지 일만 해요. 변경 하나의 영향 요약을 쓰는 일, 그리고 담당자의 질문에 답하는 일(예: "싱가포르 A사 주문은 왜 걸렸어?"). 온톨로지를 확정하거나 주문·고객에 뭔가를 보내는 일은 하지 않아요.
8.1 도구
도구	입력	반환	쓰기 권한
search\_entities	query, types\[\]	id·이름·타입 목록 (최대 20)	없음
get\_entity	id	속성 + 직접 링크	없음
traverse	start\_id, link\_types\[\], direction, max\_depth(≤4), as\_of	노드·링크 부분 그래프	없음
get\_findings	change\_id, filters	ImpactFinding 목록 + path + rule\_codes	없음
run\_impact	change\_id	새로 만들어진 finding id (결정적 엔진 호출)	OPEN 발견 생성
get\_source	source\_id, quote?	원문 발췌 + url + retrieved\_at	없음
get\_rule	code	규칙 전문 + author\_type	없음
propose\_classification	part\_id, code, rationale, source\_ids\[\]	제안 id	OPEN 제안만
flag\_for\_review	finding\_id, reason	검토 큐 항목 id	큐 추가만
도구는 서버 함수로 만들고, 같은 함수를 UI와 평가 하네스가 같이 써요. 에이전트 전용 로직을 따로 두지 않아요.
8.2 답할지, 사람에게 넘길지
에이전트는 아래 중 하나라도 해당하면 결론을 내지 않고 flag\_for\_review를 부르고, 답변에 "담당자 확인 필요"와 이유를 적어요.
1.  발견의 confidence가 0.7 미만
2.  LICENSE 또는 SCREENING\_HIT 발견에 DEV\_ASSUMPTION 규칙이 쓰임
3.  경로에 DATA\_GAP이 있음
4.  질문이 법적 결론을 요구함 ("수출해도 돼?", "라이선스 안 받아도 돼?")
5.  출처가 tier 3(뉴스)뿐인 사실
6.  답변이 주문 상태나 고객 안내를 바꾸자는 권고가 될 때 (권고는 쓰되 결정은 사람에게 넘김)
8.3 인용 규칙
• 사실을 말하는 모든 문장은 \[S:source\_id\], \[F:finding\_id\], \[R:rule\_code\] 중 하나 이상을 붙여요.
• 인용 id는 그 턴에 도구로 실제 조회한 레코드여야 해요. 답변 후처리기(citation\_guard)가 조회 로그와 대조해서, 없는 id나 인용 없는 사실 문장이 있으면 그 문장을 빼고 경고를 남겨요.
• UI는 인용 칩을 누르면 원문 발췌와 링크를 보여 줘요.
8.4 영향 요약 형식
에이전트는 먼저 JSON으로 쓰고, UI가 문장으로 그려요.
{
  "change\_id": "chg\_copper\_refined\_2027",
  "headline": "미국행 버스바·케이블 주문 7건에 추가 관세 가능성",
  "what\_changed": \[{"text": "...", "cites": \["S:src\_wh\_copper\_2026\_12"\]}\],
  "affected": \[{"entity\_id": "ord\_0012", "impact\_kind": "COST", "estimate\_usd": 18400, "confidence": 0.82, "cites": \["F:f\_0031", "R:R-TAR-TRANSIT"\]}\],
  "needs\_human": \[{"finding\_id": "f\_0040", "reason": "DATA\_GAP: 동 질량 없음"}\],
  "assumptions": \["R-TAR-STACK 가정 사용"\],
  "disclaimer": "검토용 초안이며 법률 자문이 아님"
}
8.5 구현
• Anthropic TypeScript SDK의 tool use 루프. 한 턴에 도구 호출은 최대 12회.
• 모델 이름은 환경변수 AGENT\_MODEL·EXTRACT\_MODEL로 받아요. 기본값은 구현 시점에 claude-api 스킬로 최신 모델을 확인해 정하고, 추출은 빠르고 싼 모델, 요약·질문 답변은 중간 이상 모델로 나눠요.
• 시스템 프롬프트와 온톨로지 스키마 설명에는 프롬프트 캐싱을 걸어요.
• 모든 실행을 agent\_runs 테이블에 저장해요: 입력, 도구 호출·결과, 최종 출력, 토큰, 지연 시간, citation\_guard 경고 수. 평가와 원인 분석은 이 로그에서 해요.
• API 키가 없으면 녹화된 에이전트 출력(fixture)으로 돌아가는 DEMO\_OFFLINE=1 모드를 둬요. 공개 데모는 이 모드로 배포해요.
9. 검토 UI와 워크플로
화면은 다섯 개예요. 왼쪽 내비게이션, 상단에 기준일 선택기와 SIMULATED 데이터 배너를 항상 두어요.
화면	경로	보여 주는 것	핵심 동작
변경 피드	/changes	감지된 RegulationChange 목록: 제목, 기관, 시행일, 상태, 파싱 신뢰도, DATA\_GAP 수	파싱 결과 확인·수정, "영향 분석 실행"
영향 그래프	/changes/\[id\]/graph	변경에서 시작한 영향 경로를 층별로 배치한 그래프 (규제 → 코드 → 부품 → 제품 → 주문 → 고객). 닿은 노드는 impact\_kind별 색, 변경 전/후 토글	노드 클릭 시 오른쪽 패널에 속성·링크·근거
영향 리포트	/changes/\[id\]/report	에이전트 요약, 발견 표(주문·고객·유형·금액·신뢰도·규칙·상태), 가정 목록	인용 칩으로 원문 보기, PDF·CSV 내보내기
검토 큐	/review	OPEN 발견과 분류 제안, 우선순위 순(LICENSE·SCREENING\_HIT 먼저, 그다음 금액 큰 순)	승인·수정·반려, 단축키 A/E/R, 일괄 승인은 신뢰도 0.9 이상만
평가 대시보드	/eval	최근 평가 실행의 지표, 실패 사례 목록과 원인 분류	실패 사례에서 agent\_runs 로그로 이동
검토 워크플로:
1.  변경이 감지되면 DETECTED. 파싱이 끝나면 PARSED.
2.  담당자가 파싱 결과를 확인하면 REVIEWED. DATA\_GAP은 값을 채우거나 "가정하고 진행"을 고르고 가정 내용을 적어요.
3.  영향 분석을 실행하면 발견이 OPEN으로 검토 큐에 들어가요.
4.  담당자가 각 발견을 처리해요. 반려와 수정에는 사유 코드가 필수예요: WRONG\_CLASSIFICATION, WRONG\_OWNERSHIP, RULE\_NOT\_APPLICABLE, FALSE\_MATCH, DATA\_STALE, AMOUNT\_WRONG, OTHER.
5.  사유 코드는 평가 대시보드의 원인 분류(데이터·규칙·모델·파이프라인)로 이어져요. 예를 들어 FALSE\_MATCH는 매칭 임계값, WRONG\_OWNERSHIP은 지분 데이터 문제예요.
6.  모든 발견이 처리되면 변경 하나의 "검토 완료 리포트"를 내보낼 수 있어요. 리포트 맨 아래에 사람이 고친 항목 수와 검토자를 남겨요.
UI 원칙: 에이전트가 쓴 문장과 사람이 확정한 문장을 색으로 구분해요. 금액은 항상 "추정"이라는 라벨과 계산식 툴팁을 보여 줘요. 빈 상태(발견 없음)에도 "어느 범위를 확인했는지"를 보여 줘요.
9.1 디자인 스타일: 데이터 우선 다크 워크스페이스
UI는 Palantir가 오픈소스로 공개한 React UI 툴킷 Blueprint를 직접 쓰고, 분석가가 하루 종일 켜 두는 워크스페이스 느낌으로 만들어요. Blueprint는 "복잡하고 데이터가 빽빽한 데스크톱 웹 인터페이스"에 맞춰 만들어졌고 Apache 2.0 라이선스예요. 패키지는 core, icons, table, select, datetime, colors를 쓰고, 설치 시점의 최신 메이저 버전(현재 6.x)으로 맞춰요.
분위기 원칙:
1.  데이터가 주인공: 장식, 일러스트, 큰 히어로 영역 없이 표·그래프·속성 패널이 화면의 90%를 차지해요.
2.  다크 테마 기본: &lt;body&gt;에 Blueprint의 Classes.DARK를 붙여요. 라이트 테마는 토글로만 제공해요.
3.  색은 의미일 때만: 바탕은 회색 계열, 색은 상태와 의도(intent)에만 써요. 강조색은 파랑 하나.
4.  촘촘한 밀도: 스크롤 없이 한 화면에 많이 보이게 하되, 정렬과 간격으로 읽히게 해요.
5.  객체 중심 탐색: 어느 화면에서든 객체(부품·회사·주문)를 클릭하면 오른쪽 인스펙터에 같은 모양의 객체 카드가 열려요. 속성, 링크, 근거, 관련 발견 순서로요.
레이아웃:
+---------------------------------------------------------------+
| Navbar 50px: 앱 이름 | 전역 검색(⌘K) | 기준일 | SIMULATED 태그  |
+------+-----------------------------------------+--------------+
| Rail | Main (표 또는 그래프)                   | Inspector    |
| 48px | 상단 툴바 32px: 필터·보기 전환·내보내기 | 360px, 접힘 |
| 아이콘 |                                         | 객체 카드    |
+------+-----------------------------------------+--------------+
| Status bar 24px: 마지막 수집 시각 | 데이터 출처 수 | OFFLINE 모드  |
+---------------------------------------------------------------+
최소 폭은 1280px이고 모바일은 지원하지 않아요. Blueprint 자체가 모바일 우선 툴킷이 아니에요.
색 토큰: hex 값을 직접 쓰지 않고 @blueprintjs/core의 Colors(예: Colors.BLUE3)와 --bp- CSS 변수를 쓰요. 앱 전용 의미 토큰만 src/ui/tokens.ts에 모아요.
의미 토큰	매핑	쓰는 곳
impact.cost	Blueprint warning (주황)	COST 발견, 그래프 노드 테두리
impact.license	danger (빨강)	LICENSE 발견
impact.screening	danger + 점선 테두리	SCREENING\_HIT, 다른 빨강과 모양으로도 구분
impact.gap	회색 + 점선	DATA\_GAP
review.approved	success (초록)	승인된 발견
rule.assumption	보조 팔레트의 노랑 계열	DEV\_ASSUMPTION 규칙 칩
accent	primary (파랑)	선택 상태, 주 버튼, 링크
origin.simulated	보조 팔레트의 보라 계열	SIMULATED 태그
색만으로 의미를 전하지 않아요. 모든 상태에 아이콘이나 텍스트 라벨을 같이 두고, 대비는 WCAG AA 이상을 확인해요.
타이포그래피:
• 본문은 Blueprint 기본 시스템 폰트 스택, 한글은 Pretendard를 앞에 추가해요.
• 크기는 14px 본문, 12px 표·보조, 제목은 16\~20px까지만. 큰 디스플레이 글꼴은 쓰지 않아요.
• HS 코드, ECCN, 객체 id, 주문번호는 고정폭 글꼴(Blueprint monospace 변수).
• 숫자는 font-variant-numeric: tabular-nums로 자릿수를 맞추고 오른쪽 정렬, 금액은 천 단위 구분과 통화 코드를 붙여요.
• 라벨·섹션 제목은 11\~12px 대문자(영문)·자간 넓힘으로, 본문과 위계를 나눠요.
간격과 밀도: 기본 단위는 Blueprint 토큰 --bp-surface-spacing(4px)이에요. 입력·버튼 높이는 기본 30px, 툴바 안에서는 small(24px). 표 행 높이는 28px, 셀 좌우 패딩 8px. 모서리 반경은 토큰 기본값(4px) 그대로, 그림자는 elevation 0\~2만 쓰고 팝오버·다이얼로그에만 3\~4를 써요.
컴포넌트 매핑:
화면 요소	Blueprint 컴포넌트	규칙
상단 바	Navbar	앱 이름은 텍스트 워드마크만
전역 검색	Omnibar (select)	⌘K, 객체 타입 아이콘 + id 표시
발견·주문 표	@blueprintjs/table의 Table2	열 크기 조절, 고정 첫 열, 셀 선택 복사, 가상 스크롤
작은 속성 표	HTMLTable compact + striped	인스펙터 안 속성 목록
상태·규칙·인용 칩	Tag minimal + intent	인용 칩은 Popover로 원문 발췌 표시
객체 인스펙터	고정 패널 (좌우 분할)	상세가 길면 Drawer
탭	Tabs	속성 / 링크 / 근거 / 발견
변경 목록 트리	Tree	관할권 → 기관 → 변경
면책·가정 안내	Callout intent warning	리포트 상단 고정
검토 단축키	HotkeysProvider + useHotkeys	A 승인, E 수정, R 반려, J/K 이동
알림	OverlayToaster	실행 완료·실패만
아이콘	@blueprintjs/icons	객체 타입마다 아이콘 하나를 고정
그래프 뷰: 그래프는 Blueprint에 없으니 React Flow(@xyflow/react)와 계층 레이아웃(dagre 또는 elkjs)으로 그려요. 왼쪽에서 오른쪽으로 규제 → 코드 → 부품 → 제품 → 주문 → 고객 열을 고정하고, 노드는 다크 회색 바탕의 작은 카드(아이콘 + 이름 + 고정폭 id)예요. 영향받은 노드는 의미 토큰 색의 테두리, 영향 경로의 엣지는 강조색, 나머지는 흐리게. 배경은 아주 엷은 점 격자, 미니맵과 확대·축소 컨트롤은 오른쪽 아래예요. 노드 200개까지 60fps를 목표로 해요.
하지 않을 것: Palantir 로고·상표·제품명(Foundry, Gotham, AIP)을 화면이나 README에 쓰지 않아요. 제휴나 공식 제품처럼 보이는 문구도 안 돼요. README에는 “UI는 오픈소스 Blueprint(Apache 2.0) 사용”이라고만 적고, Apache 2.0 고지를 지켜요. 그라데이션, 글래스모픽, 큰 둥근 모서리, 장식용 애니메이션도 쓰지 않아요.
스타일 구현 규칙: Tailwind나 다른 컴포넌트 라이브러리를 섞지 않아요. Blueprint CSS와 충돌하기 때문이에요. 앱 전용 스타일은 CSS Modules에서 --bp- 변수와 tokens.ts만 참조해요. Phase 6 시작 전에 /styleguide 페이지를 만들어 토큰·컴포넌트·그래프 노드를 한 화면에서 점검해요.
10. 평가 계획과 골드 테스트셋
"잘 됐다"는 영향받는 주문을 놓치지 않고, 모든 주장에 맞는 근거가 있고, 불확실한 건 사람에게 넘긴 것이에요. 놓친 영향이 잘못 걸린 영향보다 비싸서 재현율을 정밀도보다 높게 잡아요.
10.1 지표와 목표
영역	지표	목표	측정 방법
변경 파싱	필드 정확도	≥ 0.90	골드 10건의 필드별 일치
변경 파싱	인용 유효성 (인용문이 원문에 존재)	100%	문자열 대조
영향 탐지	재현율 (주문 단위)	≥ 0.95	골드 기대 발견과 비교
영향 탐지	정밀도 (주문 단위)	≥ 0.80	같음
영향 탐지	금액 오차	≤ 1% (결정적 계산)	골드 금액과 비교
스크리닝	재현율	≥ 0.95	이름 쌍 40개
스크리닝	오탐률	≤ 10%	같음
에이전트	인용 정밀도 (인용이 그 문장을 뒷받침)	≥ 0.95	LLM 판정 + 사람 표본 20개로 보정
에이전트	근거 없는 문장 비율	≤ 2%	citation\_guard 로그
에이전트	넘겨야 할 질문을 넘긴 비율	≥ 0.90	질문 10개
에이전트	답할 수 있는데 넘긴 비율	≤ 0.10	질문 10개
검토	사람이 고친 비율, 사유별 분포	추적만	ReviewDecision
운영	영향 분석 시간 p50 / 요약 시간 p50 / 요약 1건 비용	&lt; 3초 / &lt; 30초 / 기록	agent\_runs
10.2 골드 테스트셋 (eval/gold/)
• 변경 10건 (changes.yaml): 실제 시나리오 A·B와 변형 8개. 변형은 경계 조건을 노려요. 시행일 직전 선적·직후 통관, 3단 BOM 속 동 부품, 동 질량 누락, 특정 HS만 세율 변경, 목록 삭제, 예외 국가 지정, 의존 관세 합산, 모호한 표현.
• 기대 발견 (expected\_findings.yaml): 변경별로 영향받아야 하는 주문 id, impact\_kind, 금액, 꼭 거쳐야 하는 규칙 코드, 그리고 걸려선 안 되는 주문 id.
• 지분 시나리오 6개: 51%/49% 경계, 3단 지분 사슬, 합계 50% (두 제재 대상이 30%·25%), 지분 정보 끊김, 상장사 모회사, 배송지와 모회사 국가가 다른 경우.
• 이름 쌍 40개 (screening\_pairs.csv): 참 일치 20(로마자 표기 차이, 법인 접미사, 띄어쓰기, 약어)과 거짓 일치 20(흔한 단어만 공유, 같은 이름 다른 국가). 전부 SIMULATED 이름으로 만들어요.
• 에이전트 질문 20개 (agent\_questions.yaml): 답해야 할 질문 10개(기대 답과 필수 인용 id), 넘겨야 할 질문 10개(법적 결론 요구, DATA\_GAP, 뉴스만 있는 사실 등).
10.3 실패 원인 분류
평가 리포트는 실패마다 원인을 하나로 태깅해요. 이 분류가 데모에서 "문제를 어디서 고쳐야 하는지 아는 사람"임을 보여 주는 부분이에요.
• 데이터: 시드·분류·지분·동 질량 누락 또는 오류, 오래된 원본
• 규칙: 임계값·조건이 틀리거나 없는 규칙
• 모델: 파싱 오류, 인용 없는 주장, 넘겨야 할 걸 답함
• 파이프라인: 수집·링크·전파 코드 버그
평가는 pnpm eval로 돌고, 결과를 eval/reports/{date}.md와 대시보드에 남겨요. 결정적 지표는 CI에서 매 PR마다, LLM이 들어가는 지표는 수동 실행으로 돌려요.
11. 기술 스택과 저장소 구조
혼자 만드는 데모라 언어 하나, DB 하나, 배포 하나로 줄여요.
영역	선택	이유
언어	TypeScript (strict)	프론트·서버·수집 스크립트·평가를 한 언어로, 타입을 스키마와 공유
앱	Next.js (App Router)	UI와 서버 함수(에이전트 도구)를 한 저장소에
UI	Blueprint 6.x + React Flow	9.1장 참고
DB	PostgreSQL 16 (로컬은 Docker)	그래프가 수천 노드 수준이라 그래프 DB 없이 edges 테이블 + 재귀 CTE로 충분하고, 시간 범위·JSONB·트랜잭션을 한 곳에서 처리
ORM·검증	Drizzle ORM + zod	스키마를 코드로 관리하고 같은 zod 스키마를 LLM 추출 검증에도 사용
LLM	Anthropic TypeScript SDK (@anthropic-ai/sdk)	tool use, 프롬프트 캐싱
수집 CLI	tsx로 실행하는 TS 스크립트, XLSX는 SheetJS	별도 런타임 없이
퍼지 매칭	직접 구현 (Jaro-Winkler, 토큰 집합)	로직이 짧고, 평가로 튜닝하려면 코드가 보여야 함
테스트	Vitest (단위·규칙·전파), Playwright (데모 시나리오 E2E)	
CI	GitHub Actions: lint, typecheck, test, 결정적 eval	
배포	공개 데모는 DEMO\_OFFLINE=1 + 미리 만든 JSON 스냅샷으로 DB 없이 배포 (Vercel 또는 Cloudflare)	API 키·DB 비용 없이 누구나 눌러 볼 수 있게
패키지는 위에 이름이 나온 것만 설치하고, 다른 패키지가 필요하면 이름과 이유를 먼저 제안해서 내 확인을 받아. 패키지 이름을 추측해서 설치하지 마.
저장소 구조:
tradegraph/
  SPEC.md                  # 이 문서
  CLAUDE.md                # 작업 규칙 요약 (Phase 0에서 생성)
  README.md                # 데모 설명, 스크린샷, 면책, 데이터 출처·라이선스
  docs/
    sources.md             # 출처별 URL, 확인일, 라이선스, 확인한 사실
    decisions.md           # 설계 결정 기록 (ADR 한 줄씩)
    interview\_guide.md
  src/
    app/                   # Next.js 화면: changes, review, eval, styleguide
    ui/                    # tokens.ts, 공통 컴포넌트, 그래프 노드
    ontology/              # Drizzle 스키마, zod 타입, 그래프 조회(traverse)
    ingest/                # 소스별 fetch·normalize·load, 공통 재시도·해시
    detect/                # fr\_watcher, csl\_differ, hts\_differ, kr\_tariff\_differ
    parse/                 # 변경 추출 프롬프트, 인용 검증
    impact/                # 결정적 전파 엔진, 금액 계산
    rules/                 # 규칙 로더·평가기
    screening/             # 이름 정규화, 매칭
    agent/                 # 도구 정의, 루프, citation\_guard
  rules/                   # \*.yaml 규칙, \_\_tests\_\_/
  seed/                    # SIMULATED CSV: companies, parts, products, bom, orders, ownership
  data/raw/ data/staged/   # .gitignore (용량 큰 원본은 커밋하지 않음)
  fixtures/                # 테스트용 녹화 응답, 오프라인 데모 스냅샷
  eval/gold/ eval/reports/
  scripts/                 # pnpm ingest, pnpm impact, pnpm eval, pnpm snapshot
12. 단계별 마일스톤과 완료 기준
한 번에 한 Phase만 진행해. Phase가 끝나면 완료 기준을 하나씩 ✅/❌로 보고하고, 바꾼 파일 목록과 남은 의문점을 적고 멈춰. ❌가 있으면 다음 Phase로 넘어가지 마. Phase마다 커밋은 작게 나눠 하고, docs/decisions.md에 그 Phase의 설계 결정을 한 줄씩 남겨.
Phase 0. 뼈대
• 할 일: 저장소 초기화, CLAUDE.md(이 문서 13장 작업 규칙 요약), ESLint·Prettier·tsconfig strict, Vitest, Docker Compose Postgres, GitHub Actions, Blueprint 다크 테마 앱 쉘(Navbar·Rail·Main·Inspector·Status bar 빈 자리).
• 완료 기준: pnpm dev에서 다크 쉘이 보임 / pnpm lint &amp;&amp; pnpm typecheck &amp;&amp; pnpm test 통과 / CI 녹색 / .env.example만 커밋되고 .env는 무시됨.
Phase 1. 출처 검증 (코드보다 사실 먼저)
• 할 일: 5장 표의 모든 소스를 직접 열어 docs/sources.md에 URL, 확인일, 형식, 키 필요 여부, 라이선스, 호출 제한을 적어. 정련동 15% 포고문 원문에서 대상 HTS 코드·예외·기존 50% 관세와의 관계를, Export Controls Modernization Act 원문에서 우려국 정의·대상 칩 기준·최종 모회사 정의를 인용과 함께 뽑아. 이 문서의 사실과 다르면 차이를 표로 보고해.
• 완료 기준: MVP 필수 소스 전부 행이 있음 / 확인 못 한 항목은 "미확인"으로 목록화 / 시나리오 A·B의 핵심 사실마다 1차 출처 인용이 있음 / 임시 탐색 코드 외에 제품 코드는 없음.
Phase 2. 온톨로지와 가상 데이터
• 할 일: 4장 스키마를 Drizzle로 구현, edges 시간 범위, traverse() 재귀 CTE. seed/ CSV 작성(SKU 6, 부품 약 40, 공급처 12, 고객 10, 주문 30, 3단 지분 사슬 포함). 시드 회사명을 CSL과 대조하는 충돌 검사 스크립트.
• 완료 기준: pnpm seed 성공 / 모든 시드 행이 SIMULATED / traverse 테스트 10개 통과(다단 BOM, 지분 사슬, as\_of 기준일) / 실제 목록과 이름이 겹치는 시드 없음.
Phase 3. 공개 데이터 수집
• 할 일: HTS(챕터 74·84·85), CSL, 한국 관세율표, Federal Register 수집기. fetch·normalize·load·link·validate 단계별 CLI. 테스트용 녹화 응답.
• 완료 기준: 소스별 수집 리포트(건수·누락·실패 행) 생성 / 같은 원본 재실행 시 DB 변화 0건 / 테스트는 네트워크 없이 통과 / 시드 부품의 HS 코드가 실제 HTS 코드에 연결됨.
Phase 4. 변경 감지와 파싱
• 할 일: 감지기 4종과 수동 입력, LLM 추출 + 인용 검증. 시나리오 A·B는 실제 원문으로, C는 SIMULATED 목록 등재로 만들어.
• 완료 기준: 세 시나리오가 PARSED / 인용 유효성 100% / 골드 변경 10건 필드 정확도 ≥ 0.90 / 원문에 없는 값은 DATA\_GAP으로 남음.
Phase 5. 규칙과 영향 전파 엔진
• 할 일: rules/\*.yaml 로더·평가기, 6장 알고리즘 A·B·C, 금액 계산, 스크리닝 매칭, 지분 추적. pnpm impact &lt;change\_id&gt;.
• 완료 기준: 규칙마다 테스트 ≥ 1 / 골드 기대 발견 기준 재현율 ≥ 0.95, 정밀도 ≥ 0.80 / 스크리닝 재현율 ≥ 0.95, 오탐률 ≤ 10% / 같은 입력 두 번 실행 시 발견 해시 동일 / 발견마다 path와 rule\_codes가 있음.
Phase 6. 화면
• 할 일: /styleguide 먼저, 그다음 변경 피드·영향 그래프·영향 리포트·인스펙터. 9·9.1장 규칙대로.
• 완료 기준: 1장 데모 스토리 1\~5단계를 Playwright로 재현해 통과 / 1280px에서 가로 스크롤 없음 / 그래프 노드 200개에서 패닝이 끊기지 않음 / 의미 토큰 대비 AA / 화면에 Palantir 상표·제품명 없음.
Phase 7. 에이전트
• 할 일: 8장 도구·루프·citation\_guard·영향 요약 JSON, agent\_runs 로그, DEMO\_OFFLINE fixture.
• 완료 기준: 에이전트 질문 20개 평가에서 10.1장 목표 충족 / 인용 없는 사실 문장이 화면에 나가지 않음 / API 키 없이도 오프라인 모드로 같은 화면이 동작.
Phase 8. 검토 워크플로와 평가 대시보드
• 할 일: 검토 큐, 단축키, 사유 코드, 검토 완료 리포트 내보내기, /eval 대시보드와 실패 원인 분류.
• 완료 기준: 발견 20개를 키보드만으로 처리 가능 / 반려 사유가 대시보드의 원인 분류에 반영 / pnpm eval 결과가 대시보드와 일치.
Phase 9. 패키징
• 할 일: pnpm snapshot으로 오프라인 데모 데이터 생성, 배포, README(문제·데모 GIF·아키텍처·평가 결과·출처·라이선스·면책), 3분 데모 대본 docs/demo\_script.md.
• 완료 기준: 공개 URL이 키 없이 동작 / README의 모든 수치가 최신 eval 리포트와 일치 / 모든 화면에 SIMULATED 배너와 면책 문구가 보임.
13. 리스크, 면책, 작업 규칙
13.1 리스크와 대응
리스크	영향	대응
규정 원문이 아직 안 나왔거나 바뀜 (BIS 후속 규칙은 약 2027-03-02 예정)	데모의 사실이 틀려짐	모든 사실에 확인일을 달고, docs/sources.md를 Phase 9 전에 한 번 더 확인
포고문 부속서가 이미지라 HTS 범위를 자동으로 못 뽑음	시나리오 A 범위 누락	수작업 입력 + 출처, DATA\_GAP 표시
실제 회사를 제재 대상처럼 보이게 함	명예·법적 문제	가상 이름만 사용, 실제 목록 항목은 출처 링크가 있을 때만, 시드 충돌 검사
LLM이 없는 근거를 지어냄	신뢰 상실	인용 문자열 대조, citation\_guard, 전파는 결정적 코드
암묵지 규칙이 사실 같아 보임	잘못된 실무 판단	author\_type 표시, DEV\_ASSUMPTION은 노란색, 인터뷰 전까지 가설로 표기
데이터 라이선스 위반	공개 배포 문제	출처별 라이선스를 README에 표기, OpenSanctions 가공본은 상업 사용 금지 조건 확인, 관세청 데이터는 출처 표시
범위가 커짐	완성 못 함	3장 비범위를 지키고, 새 기능은 docs/backlog.md에만 적음
13.2 면책 문구 (README와 모든 리포트 상단)
이 프로젝트는 포트폴리오용 데모입니다. 회사·제품·주문 데이터는 모두 가상(SIMULATED)입니다.
규정 정보는 표시된 확인일 기준 공개 자료를 요약한 것이며 법률·관세·수출통제 자문이 아닙니다.
실제 판단은 원문과 전문가 확인을 거쳐야 합니다.
13.3 Claude Code 작업 규칙
1.  한 번에 한 Phase. 끝나면 완료 기준을 ✅/❌로 보고하고 멈춰.
2.  사실관계(세율, 시행일, 목록 구조, API 조건)는 추측하지 말고 출처를 열어 확인한 뒤 docs/sources.md에 적어. 확인이 안 되면 "미확인"으로 남기고 나에게 물어봐.
3.  이 문서와 다르게 만들고 싶으면 이유를 먼저 적고 내 확인을 받아.
4.  패키지는 11장에 있는 것만 설치해. 다른 게 필요하면 이름·이유·대안을 먼저 제안해.
5.  외부 API 호출은 테스트에서 하지 마. 녹화한 fixture만 써.
6.  비밀값은 .env에만. 코드·로그·커밋에 키를 남기지 마.
7.  실제 회사 이름은 공개 목록에서 가져온 것만, 출처 링크와 함께 써.
8.  테스트가 깨지면 테스트를 지우거나 건너뛰게 하지 말고 원인을 고쳐.
9.  커밋은 작게, 메시지는 영어 명령형(Add CSL differ).
10.  Phase 보고 끝에 "다음 Phase에서 내가 결정해야 할 것"을 최대 3개 적어.
13.4 출처 (2027-01-01 확인)
• 백악관 팩트시트: 정련동 15%(2027-01-01), 30%(2028-01-01)
• Proclamation 10962: 반가공 동제품·파생제품 동 함량 50% (2025-08-01)
• Chip Dispatch: Export Controls Modernization Act 시행 보도 (2차 출처, 법 원문 확인 필요)
• USITC 오픈데이터 (HTS)
• ITA Consolidated Screening List
• Federal Register REST API
• 관세청 품목번호별 관세율표
• 관세청 신성질별 국가별 수출입실적 API
• OFAC Sanctions List Service
• OpenSanctions: EU FSF
• Blueprint (GitHub, Apache 2.0)
• Blueprint 디자인 토큰 사용법