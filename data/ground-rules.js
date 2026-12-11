/* 地上・海上専用の基本規則。地形とは独立し、宇宙の性能表には適用しない。 */
window.WOS_GROUND_RULES = {
  clock: { minutesPerSecond:1 }, // 地上戦はゲームの1秒で作戦の時計が1分進む（#509）
  visual: {
    realTimeAnimation:false, // ユーザー決定 2026-12-02: 模型の動きも倍速どおり
    terrainShadowsOff:false // 比較用。建物や木の影が変わるため既定は切。
  },
  bands: { heights: { ground:0, low:12.288, high:40 }, transitionSec:5, weakFire:.5, fireEvery:1, initial:{fireEvery:1.5}, dimOpacity:.15, gridStep:8 }, // 戦闘単位。高高度10 kmはユーザー決定 2026-11-28。
  // 撃破後の描画専用（ユーザー 2026-11-28）。秒数・個数・確率は仮。
  wreckVisuals:{
    limit:10,detailPixels:5,farSmokePuffs:4,
    walkingWas:{lifeSec:5,collapseSec:1,fadeSec:1.5},
    vehicle:{lifeSec:14,fadeSec:3,turretChance:.3,turretFlightSec:1},
    aircraft:{durationSec:[1.8,3],smokePuffs:16,smokeSec:2.4,impactSize:.74,fragments:[2,3]},
    support:{durationSec:[5,7],smokePuffs:22,smokeSec:4.4,impactSize:1.65,fragments:[1,2]}
  },
  // 距離は km、時間はゲーム秒。重力は 9.8 m/s² を 1ゲーム秒＝60秒で換算。
  airCombat: {
    moraleFactor:.3, // 航空機からの攻撃で受ける士気の減りの倍率（ユーザー決定 2026-11-29。一度0.5にしてから0.3）
    cruiseKmSec:{fighter:10.5,attack:7.5,supportAircraft:7}, minSpeedFactor:.6, maxSpeedFactor:1.22, speedVariation:.045,
    turnGravityKmSec2:9.8*60**2/1000, turnLoadG:{fighter:[5,7],attack:[3,4],supportAircraft:[1.5,2]}, maxPitchDeg:28, pitchRateDeg:85,
    sectorKm:12, // 仮。航空巡回（#521）と同じ左下 A1 の格子。
    // #521 の仮値。km とゲーム秒。盤の縁では経路を段階的に内側へ寄せる。
    patrol:{sectorsPerSquad:4,chaseKm:12,insetKm:[1.2,2,3,4,5,6.5],cornerKm:2.8,minCornerKm:1,
      sampleKm:.25,entrySamples:12,entryDistanceWeight:.2,retrySec:.25,phaseResponse:.8,variationMix:.12,
      wingKm:.18,pairKm:.55,npcSectors:2,npcFighterSectors:[2,4],npcReselectSec:30,npcAttackTriggerSec:10},
    pitchSpeedFactor:.65, speedResponse:3, stepSec:.05, boundaryMarginKm:1,
    pairDelaySec:.55, wingDelaySec:.14, pairAngleDeg:23, wingAngleDeg:2.5, reentryAngleDeg:110,
    ground:{entryKm:11,pullKm:8,diveKm:4,exitKm:4.5,lowKm:.24,diveDeg:18},
    // 仮。巡航・低高度の W.A.S. への射撃通過と、その後の上昇。
    strafe:{lowKm:.32,climbKm:2.2},
    wasPass:{climbAboveKm:1.8},
    // 仮。支援機は上限1.5〜2 Gの内側に広い旋回を取る。
    support:{entryKm:2,exitKm:2,turnRadiusKm:.75},
    // 仮。広域支援機への迎撃と、投下進入外での回避。
    intercept:{heightBandKm:1.5,belowKm:.45,rearKm:3,sideKm:.65,evadeAngleDeg:30,evadeLegKm:7},
    air:{minHeightKm:1.5,maxHeightKm:6,heightAdvantageKm:1.3,diveSec:.48,exitKm:6,tailSec:.75,tailAngleDeg:24,peelDeg:45,leadSec:1.2,
      // 戦闘機との交戦では攻撃機が低く直進し、戦闘機も通過後に間隔を開ける（仮）。
      attack:{maxHeightKm:3,escapeHeightKm:1.1,fighterExitKm:14,breakAwayKm:3,passTurnDeg:30},
      fighter:{maxPitchDeg:42,pitchRateDeg:145,diveSec:.62,exitKm:3.5,climbLookAheadSec:.2,divePitchBiasDeg:12,passDiveSec:.22}} // 戦闘機の一撃離脱は仮。
  },
  // 飛ぶ速さ（ユーザー 2026-11-25）: 巡航は山や木をよけるので低空より遅く約180 km/h、低空は設定の300〜400 km/h に戦闘中の0.7倍で245 km/h。
  // 時速 = 速さの値 × 15 km（ゲームの1秒 = 1分の目安、docs/ground-tempo.md）。値は仮。
  wasFlight: { heightKm:.03, transitionSec:2, speed:{ cruise:12, low:16.3 },
    moveSupplyFactor:{ground:.5,cruise:.7,low:1}, idleSupplyPerSec:{cruise:1.05,low:2.05}, // ユーザー決定 2026-11-27。停止は補給の表示点/ゲーム秒。
    evasion:.6, // ユーザー決定 2026-11-28（仮）。
    npcMinKm:6 }, // 仮。
  wasCombat: { // #525 の仮値。距離は km。
    // 飛行中の描画専用。噴射の値は仮。riseSec・fallSec は目標との差が1割になるゲーム秒。
    thrust:{fullAccelKmSec2:3,riseSec:.1,pitchDeg:35,verticalPitchDeg:15,rollDeg:40,
      poses:['wasFly','wasFlyFire','wasFlyMove','wasFlyMarch','wasFlyUp','wasFlyDown'],
      plumeRiseSec:.06,plumeFallSec:.12,
      back:{idlePower:.4,maxPower:1.35,maxLength:2.4,accelKmSec2:6,yawDegSec:240,maneuver:.65,
        burstSec:.22,reburstSec:1.35,minPixels:.65,detailPixels:3},
      calf:{yawDegSec:[35,180],sideAccelKmSec2:[.7,4],brakeKmSec2:[1.5,5],
        maxPower:.65,transitionPower:.42,transitionSec:.24,flightPower:.25,minPixels:1.5 /* 飛行中の弱い噴射と描く下限（ユーザー決定 2026-11-29 案1。前は飛行中0・下限5） */}},
    reactiveArmor:{penetrationRatio:2,refillCost:2,fixedDamageFactor:.5}, // fixedDamageFactor: 爆弾・赤外線ミサイル（決まった打撃の武器）の初撃の倍率（ユーザー決定 2026-11-29）
    topAttackKm:1,
    shotSupplyFactor:1.3, // ユーザー決定 2026-11-28。射撃・対艦ロケットなど撃つときの補給消費倍率（wasFlight の移動・停止消費は変えない）。
    autoCruise:{supplyFraction:.3,quietSec:10},
    // 航空機との交戦機動（仮）。距離・高さは km、時間はゲーム秒。
    aircraft:{
      threatWidthKm:.9,threatLeadSec:.55,wingDelaySec:.10,pairDelaySec:.32,lingerSec:4,
      cruise:{minHeightKm:.02,maxHeightKm:.25,noticeHeightKm:3.5,noticeKm:8,
        jump:{delaySec:[.04,.52],riseSec:.36,riseKm:[.07,.19],fallSec:.62,pitchDeg:9},
        slide:{distanceKm:[.30,.60],durationSec:.44,holdSec:.24,rejoinSec:1.7,staggerSec:.14,spreadDeg:18}},
      low:{noticeHeightKm:2.5,standOffKm:.32,swayKm:.14,heightKm:.12,periodSec:[3.1,4.3],
        slide:{distanceKm:[.56,.70],durationSec:.34,rejoinSec:.85}}
    },
    // 巡航で移動するとき、採用図の矢印（歩くときの間隔）を縮める倍率（ユーザー決定 2026-11-28「移動は3倍」、採用）。.36 で4小隊16機の最大間隔は約0.87 km。
    cruiseSpacing:.36,
    // 各機の描画の仮値。時間はゲーム秒、角度はラジアン。drift・scatter は模型の長さ、height は模型の高さに対する倍率。
    cruiseMotion:{follow:12,velocityResponse:30,leadSec:.115,swarmAimSec:.45},
    cruiseDrift:{periodSec:[4.5,12.5],drift:[.4,.78],height:[.3,.58],spacingGain:.12,scatter:.16,idleFactor:.55,yawSway:.09,
      sepWidth:.95,sepHeight:.85,sepRate:26,minClearanceKm:.02},
    // 巡航陣形の崩し方と戻り方（仮）。maxRadiusKm は cruiseSpacing が既定値のときの半径。
    cruiseTurn:{staggerSec:.32,courseResponse:[3,6],yawResponse:9,maxYawSpeed:4.5,speed:[2.2,4.2],
      settleResponse:1.4,arc:[.25,.85],bankPerTurn:.08,maxRadiusKm:.588,
      enterSec:[.65,1.15],rejoinSec:[2,3.1]},
    // 巡航中の反転（おおむね120°以上の向き変更）の部隊内クロス（仮）。長さ比は模型の長さ、高さ比は模型の高さ。
    cruiseReverse:{minAngleDeg:120,turnWindowSec:.45,
      frontDelaySec:[0,.2],frontDurationSec:[1.15,1.55],
      middleDelaySec:[.1,.35],middleDurationSec:[1.65,2.2],
      rearDelaySec:[.05,.25],rearDurationSec:[2.2,2.8],
      rearMinCoverSec:1.0,rearCoverSec:[2.4,3.1],rearMaxCoverSec:4.5,
      frontLaneL:.42,frontHeightH:.38,middleArcL:[.45,.95],rearSpreadL:.48,rearHeightH:.24,
      frontPitch:.12,rearPitch:-.06,bankPerTurn:.1},
    // ユーザー決定 2026-11-28（採用）。全機が飛び回り、外周の直径は約2 km。
    swarmPattern:'all',
    // 見本の0.7 kmから全距離を2.0/0.7倍。middleKm・rearKmはrolesで自軍側へ下がる距離。
    swarmLayout:{frontRadiusKm:.2*2/.7,middleKm:.3*2/.7,rearKm:.45*2/.7,allMiddleRadiusKm:.27*2/.7,allRearRadiusKm:1,maxSpanKm:2},
    // 巡航 W.A.S. 同士の巴戦（仮）。距離は km、時間はゲーム秒、角度はラジアン。
    dogfight:{
      damageScale:1,duelEvasionGapFactor:4,duelEvasionMax:.6, // ユーザー決定 2026-11-30: W.A.S. 同士の交戦の相手からは、その場面の回避の差の4倍を高い側だけが持つ（上限0.6）。前は同じ帯は回避なし・違う帯は半分。
      cannonEvasionFactor:2,cannonMaxEvasion:.9,
      radiusKm:[.63,.78,.91],heightKm:[.054,.05,.064],periodSec:[5.8,7,9.2],
      periodVariationSec:.85,crossWidth:.53,phaseLag:.44,
      // 中隊の合流距離と組ごとの軌道（仮）。位相は周回の割合、角度はラジアン。
      mergeKm:4,sizeExponent:.5,separationPasses:3,paths:{phaseSpread:.34,angleSpread:1.2,radiusScale:[.76,1.14],wanderKm:.15,wanderSec:12,turnWander:.19},
      minHeightKm:.03,lowMaxHeightKm:.08,maxHeightKm:.2,heightWaveKm:.013,
      pairGapKm:.076,splitKm:.14,tailKm:.14,coverKm:.14,pursuit:.32,pitchLimit:.85,
      jump:{start:.15,riseSec:.7,riseKm:[.08,.12],diveSec:1.05,pitchDeg:16},
      slide:{start:.72,durationSec:.82,rejoinSec:.72,distanceKm:[.12,.19]},
      pass:{start:.28,enter:.41,exit:.54,end:.68,alongKm:.27,gapKm:[.055,.09],fireKm:.135,flashEverySec:.19},
      stray:{chance:.28,reachKm:[.065,.12],size:.075},
      wreck:{durationSec:[2,3],driftKm:.18,smokePuffs:9,smokeSec:1.15,impactSize:.27},
      // 低高度 W.A.S. 同士の巴戦（仮）。高度は低高度の段からの差。
      low:{maxSpanKm:3,heightLimitKm:.95,heightKm:[.6,.9],heightWaveKm:.05,
        periodSec:[4.1,4.7,5.3],periodVariationSec:.35,pairPhase:.27,wingDelaySec:.16,unitDelaySec:.1,
        pairGapKm:.10,splitKm:.24,tailKm:.20,pursuit:.32,
        paths:{phaseSpread:.27,angleSpread:1.05,radiusScale:[.77,1.14],wanderKm:.22,wanderSec:11,turnWander:.21},
        turnWidthKm:.32,turnClimbKm:.28,turnPitchDeg:78,turnBank:.65,
        response:6,passResponse:14,
        pass:{start:.12,enter:.26,exit:.46,end:.59,turn:.72,returnAt:.98,alongKm:1.12,fireKm:.65},
        slide:{start:.55,durationSec:.42,rejoinSec:.48,distanceKm:[.3,.6]},
        wreck:{durationSec:[5,7],driftKm:.42,smokePuffs:24,smokeSec:2.3}
      }
    },
    // 停止巡航で交戦中のロール・ピッチと揺れの速さ（仮）。角度はラジアン、速さはラジアン/ゲーム秒。
    swarmAttitude:{
      frontOrbitSpeed:1.5,frontRoll:.42,frontRollSway:.14,frontAimPitch:.55,frontClimbPitch:.22,
      middleOrbitSpeed:.95,middleSwaySpeed:2.8,middleRoll:.34,middlePitch:.24,
      rearOrbitSpeed:.58,rearSwaySpeed:2.5,rearRoll:.3,rearPitch:.2,maxYawSpeed:9,
      maneuverResponse:16 // ブースト・通過中の描画の追従率（1/ゲーム秒）。
    },
    // 技と僚機の離れ方は仮。距離・高さは km、時間はゲーム秒、Deg は度。
    swarmManeuvers:{
      slotSec:4.4,slotVariationSec:.6,pairPhase:.54,minHeightKm:.02,maxHeightKm:.17,
      // 僚機の半独立（仮）: 間隔は50 m〜数百 m でゆっくり伸縮し、相対位置も時間で回る。技の開始・向きも長機とずらす。
      pair:{gapKm:.09,minGapKm:.068,maxGapKm:.21,sideKm:.074,backKm:.09,riseKm:.068,passRiseKm:.032,
        orbitRate:[.38,.66],breatheRate:[.26,.48],heightRate:[.52,.92],heightWaveKm:.032,
        speedWaveKm:.065,speedWaveRate:[.45,.8],leadWanderKm:.042,leadWanderRate:[.32,.56],
        phaseLag:.28,phaseLagVar:.16,phaseDrift:.10,phaseDriftRate:.24,
        passAngleDeg:36,passLaneKm:.11,avoidHeightKm:.032,unitClearKm:.055},
      jump:{startSec:.9,prepSec:.55,riseSec:.8,floatSec:.3,fallSec:.86,thrustFadeSec:.12,
        launchKm:.045,riseKm:.08,variationKm:.01,pitchDeg:16},
      front:{heightKm:.09,swayKm:.06,innerScale:.48,infantryClearanceKm:.125,
        diveHighKm:.15,diveLowKm:.03,diveRadiusScale:.48,divePitchDeg:67,outerScale:1.16,
        // 飛び越え・突っ切り・射撃通過。enter/start/end/exit は技の中での進み具合（0〜1）。
        passes:{
          2:{enter:.10,start:.30,end:.70,exit:.90,radiusKm:.15,heightKm:.145},
          4:{enter:.14,start:.405,end:.595,exit:.86,radiusKm:.14,heightKm:.14,leadLaneKm:.06},
          5:{enter:.14,start:.375,end:.625,exit:.86,radiusKm:.14,heightKm:.14}
        },
        firePass:{pitchDeg:[40,70],flashEverySec:.19}},
      middle:{sideKm:.15,swayKm:.023,depthSwayKm:.015,coverKm:.088,slideKm:.058,
        heightKm:.055,heightSwayKm:.024,climbKm:.064,innerKm:.22,arcRad:.24,
        passInnerKm:.26,passHeightKm:.13,outerScale:1.12},
      rear:{sideKm:.09,swayKm:.038,depthSwayKm:.017,heightKm:.046,heightSwayKm:.026,
        sniperRiseKm:.072,innerKm:.21,arcRad:.22,dipHeightKm:.032,orbitInsetKm:.06,outerScale:1.12}
    }
  },
  // 索敵の距離・高さは戦闘単位。空の部隊が支援機を探知する距離は20 km（80戦闘単位）。距離・高さは仮値。
  sight: { site:30, basic:30, scout:30,   // 斥候の視界 4→3 km（ユーザー決定 2026-12-08）
    concealment:{scout:.5,drone:.5}, supportAircraft:100, highSupportTarget:80, forest:.6, eyeHeight:.35, heightGain:.3, heightForMax:1.2, rayStep:.5, fogStep:2, fogEvery:.5, fogAlpha:110 },
  // 天候と夜（ユーザー決定 2026-12-09。効き目の値は仮）。夜はどの作戦でも作戦の時計で来る。天候は作戦の weather に書いた所だけ（ユーザーが指示した所のみ）。
  // sight は視界の倍率 [地上, 空（航空機・ドローン）]、offroad は道のない所の速さ、noDrone はドローンを上げられない、supply は補給の減り。
  // look は見た目: amb/sun は光 [色, 強さ]、fog は遠くの靄 [色, 近い所, 遠い所]（カメラと注視点の距離に対する割合）、sky は空 [地平, 天頂]、
  // fogRGB は見えていない所を覆う色（雪は白、承認済みの B 案）、particles は粒 {kind:'rain'|'snow'|'dust', n, streak}、cover は雪の積もり。
  weather: {
    night: { dusk:'18:30', dawn:'05:30', fadeMin:60, sight:[.6,.7],
      look:{amb:[0x8aa0c8,.62],sun:[0xbccbea,.68],fog:[0x1c2a44,1.6,6.5],sky:[0x1c2a44,0x070e1c]},
      lights:{share:.18,size:3.2} }, // 街の灯り: 建物のおよそ2割の窓に灯り（ユーザー承認 2026-12-09）
    // 雲（見本承認 2026-12-09）: alt は地面からの雲の層の高さ（戦闘単位、6 km）、few/many は1万平方戦闘単位あたりの雲の数（晴れ／効き目のある天候）、
    // kmh は作戦に wind がないときの風の速さ、color は [晴れ, 雨雲, 夜]。types の clouds:true が効き目のある雲を出す。
    clouds:{alt:24,few:1.9,many:6.3,max:700,kmh:2.5,opacity:.6,color:[0xffffff,0xaab2ba,0x4a5670]},
    types: {
      rain:{name:'雨',clouds:true,sight:[.8,.8],look:{amb:[0xa4b0b8,.46],sun:[0xc8d2dc,.6],fog:[0x8a969f,.9,4.2],sky:[0x8a969f,0x6c7884],fogRGB:[138,150,159],particles:{kind:'rain',n:2200,len:1.0}},
        night:{amb:[0x7a8cb0,.54],sun:[0xa8b8d8,.56],fog:[0x1a2434,1.2,5.0],sky:[0x1a2434,0x060a12],particles:{kind:'rain',n:3600,len:1.2,color:0x8a9ab4}}},
      storm:{name:'嵐',clouds:true,sight:[.6,.5],noDrone:true,look:{amb:[0x8c98a0,.38],sun:[0xb0bcc8,.36],fog:[0x66717a,.6,2.8],sky:[0x66717a,0x4a545e],fogRGB:[102,113,122],particles:{kind:'rain',n:5200,len:1.5}}},
      snow:{name:'雪',clouds:true,sight:[.8,.8],offroad:.85,look:{amb:[0xe4ecf4,.62],sun:[0xf4f8ff,.6],fog:[0xd4dce4,.9,4.2],sky:[0xd4dce4,0xb6c4d2],fogRGB:[236,241,246],cover:[0xc4ceda,.72],particles:{kind:'snow',n:2600}}},
      blizzard:{name:'吹雪',clouds:true,sight:[.5,.4],offroad:.7,noDrone:true,look:{amb:[0xe4ecf4,.58],sun:[0xf4f8ff,.4],fog:[0xdfe5ea,.4,2.3],sky:[0xdfe5ea,0xd0d8e0],fogRGB:[236,241,246],cover:[0xc4ceda,.85],particles:{kind:'snow',n:5000,streak:true}}},
      overcast:{name:'曇り',clouds:true,look:{amb:[0xb4bcc4,.5],sun:[0xd0d6dc,.7],fog:[0xa0a8b0,1.0,4.6],sky:[0xa0a8b0,0x8a949e]}}, // 降らない雲。視界は高高度とのあいだだけ切れる
      fog:{name:'霧',sight:[.5,.6],look:{amb:[0xc8d0d4,.55],sun:[0xe8ecee,.45],fog:[0xbcc4c8,.3,2.0],sky:[0xbcc4c8,0xaab4ba],fogRGB:[188,196,200]}},
      sandstorm:{name:'砂嵐',sight:[.4,.4],noDrone:true,look:{amb:[0xd8b484,.55],sun:[0xffc890,.5],fog:[0xb88f58,.4,2.3],sky:[0xb88f58,0x9a7444],fogRGB:[184,143,88],particles:{kind:'dust',n:4500}}},
      heat:{name:'猛暑',supply:1.2,look:{amb:[0xf0dcc0,.62],sun:[0xfff0d0,1.45],fog:[0xe6dcc6,1.2,5.5],sky:[0xe6dcc6,0x9cb8d0]}}
    }
  },
  // 地点攻撃の試作値。距離は戦闘単位。散布は着弾中心の最大ずれ、威力は unitTypes の dmg。
  // 2026-11-17決定の最大値で遊ぶ。initialは将来の研究用データだけで、現在は参照しない。
  // dmgScale は地点攻撃の弾だけに掛ける威力の倍率（対地の直射は unitTypes の weapons を参照）。間接の砲撃は2倍（ユーザー決定 2026-11-17）。
  // minScatterDiameter10KmM は10kmでの最小直径（m）、scatterRatioは距離に対する直径の比。
  strike: {
    vehicle:{delay:2,radius:.4,dmgScale:3,areaRadius:2,spread:.08,reload:4,initial:{radius:.2,reload:6}}, // 地点攻撃だけ3倍（ユーザー決定 2026-11-17。爆風が小さくなり強化歩兵への効きが前の約0.28倍だった）
    // 88 mm 砲の間接発射間隔は 76 mm の1.5倍（仮、ユーザー決定 2026-11-28）。
    was:{delay:5,radius:.4,dmgScale:2,areaRadius:7,reload:12,minScatterDiameter10KmM:25,initial:{radius:.2,reload:18}},
    artillery:{delay:5,radius:.8,dmgScale:2,areaRadius:7,spread:2,reload:8,minScatterDiameter10KmM:25,initial:{radius:.4,reload:12}},
    guidedRocket:{delay:5,radius:1.2,dmgScale:2,areaRadius:7,reload:30,rocketsPerVolley:12,burstInterval:.25,scatterRatio:.02,initial:{radius:.6,burstInterval:.5,reload:45}},
    // ユーザー決定 2026-11-29: 爆風中心で1体に60。装甲による爆風半径の縮小を外す。
    supportAircraft:{delay:7,radius:2.4,areaRadius:9,spread:2,reload:10,bombsPerPass:6,damagePerBody:60,blastRadiusFactor:1,initial:{radius:1.2,reload:15,bombsPerPass:4}},
    battleship:{delay:8,radius:1.2,dmgScale:2,areaRadius:10,reload:10,scatterRatio:.004,initial:{radius:.6,reload:15}},
    sea:{delay:8,radius:.48,dmgScale:2,areaRadius:10,reload:10,minScatterDiameter10KmM:25,initial:{radius:.24,reload:15}},
    // 海の艦・橋・未指定兵科の倍率、aiBodiesは仮（#448）。
    armor:{supply:1.3,infantry:1,commando:1,mechanicalAssault:1,heavyInfantry:.35,apc:.35,scout:.35,artillery:.35,mobileAA:.35,guidedRocket:.35,engineer:.35,vehicle:.15,was:.2,sea:.15,bridge:1,default:1},
    // #501 の仮値。armor は爆風の半径に使い、softTarget は当たったときの威力に使う。
    softTarget:{
      infantry:2,commando:2,supply:2,mechanicalAssault:1.8,heavyInfantry:1.5,
      apc:1.25,scout:1.25,engineer:1.25,artillery:1.25,guidedRocket:1.25,mobileAA:1.25,
      vehicle:1,was:1,sea:1,bridge:1,default:1
    },
    morale:{vehicle:2,was:2,artillery:2.5,guidedRocket:2.5,supportAircraft:2.5,battleship:2.5,sea:2.5},
    suppress:{
      profiles:{
        infantry:'infantry',commando:'infantry',mechanicalAssault:'infantry',supply:'infantry',heavyInfantry:'heavyInfantry',
        vehicle:'heavyVehicle',was:'heavyVehicle',apc:'lightVehicle',scout:'lightVehicle',engineer:'lightVehicle',
        artillery:'lightVehicle',guidedRocket:'lightVehicle',mobileAA:'lightVehicle'
      },
      infantry:{seconds:10,speed:.1},heavyInfantry:{seconds:10,speed:.4},shock:{seconds:5,speed:.7},
      mobility:{runningGear:{seconds:30,speed:.4},engine:{seconds:60,speed:.15}},
      chances:{heavyVehicle:{runningGear:.15,engine:.05,destroy:.01},lightVehicle:{runningGear:.25,engine:.08,destroy:.03}}
    },
    unseenSpread:2,aiBodies:3,effectSec:.8
  },
  // 輸送・架橋の試作値。距離は戦闘単位、橋の幅判定は water の km。
  transport: { boardRange:1.6, unloadKm:.4, wreckLoss:.5, repathSec:.5 },
  landing: { capacity:2, seconds:10, damageFactor:1.3 }, // 海の揚陸艦だけの仮値。沈没時は搭載中隊を全滅扱い。
  engineering: { seconds:20, hp:40, workRange:2.4, bankMarginKm:.12, laneHalfKm:.4 },
  // 地上試作専用。硬さ1点=耐久20の仮換算。宇宙艦の表・倍率は使わない。
  // moraleMax は士気の最大の倍率（max×倍率）。歩兵は他の兵科より士気が高い（ユーザー決定 2026-11-17）。W.A.S. の2は #501 の仮（士気を戻しても正面の戦車1隊に勝つ役割を保つ）。
  supply: {max:100,moraleMax:{infantry:3,heavyInfantry:1.5,commando:3,mechanicalAssault:5,was:2} /* 強化歩兵・コマンドは300、機械化突撃兵は500（ユーザー決定 2026-11-29） */,refill:2,refillWait:2,move:2,shot:.5,strike:4,build:.2,giveKm:3,give:4,moraleGiveMax:.8,moraleGiveCost:.5,
    giveStart:.8,approachKm:1,followKm:1.5,giveRepath:1,aiFocusBelow:.5, // 分配の開始割合はユーザー決定、距離・間隔・NPCの割合は仮（#486）
    rearGapKm:.5,retreatSafeKm:5,retreatSearchKm:12,retreatFallbackKm:5,retreatQuietSec:20,retreatCheckSec:1, // #508 の仮値
    terrainMove:{'平地':1,'沼地':3,'山岳':3,'砂漠':2},terrainIdle:['沼地','山岳','砂漠'],idleMorale:.05,
    moraleCut:.5,moraleLoss:2,moraleBodyLoss:.5,dugSec:60, // #501 の仮値
    siteRefill:2,siteMoraleRefill:1.5, // 味方拠点の円の中では補充と士気回復をこの倍に（道路は1倍。ユーザー決定 2026-11-25）
    moraleRefill:2,restWait:5,hitSlow:.65,hitSeconds:2,
    // 直射で足が止まる・押し下げ・命令優先（ユーザー決定 2026-12-04、仮）。
    // directSlow: この数秒（window）に受けた直射の損害（装甲・回避のあと、士気の軽減の前）が、毎秒最大耐久の何割かを rate とし、速さに 1/(1+rate/rateRef) を掛ける（rateRef .01 では第一節が操作なしで勝てたので .02）。
    //   砲撃の減速（strike.suppress）とは掛け算。直射と砲撃を合わせた下限が floor。hitSlow は使わない（前の一律0.65倍）。
    // orderFirstMoraleCut: 命令優先（stance evade）の隊は士気による損害の軽減を受けない（false）。
    // yield: 自動交戦の隊は、直射で削られる士気（毎秒）が撃ってきた相手の減りより minLoss 以上大きいあいだ、撃ってくる向きの反対へ下がる（両方が下がらないよう、押し負けた側だけ）。速さは士気だけで決め、自分の速さ × max ×（1 − moraleWeight × 士気の割合）。
    //   撃ってくる向きの平均の長さが surrounded 未満（囲まれている）なら下がらない。持ち場から km を超えては下がらない。
    directSlow:{window:3,rateRef:.02,floor:.1},orderFirstMoraleCut:false,
    yield:{max:.3,moraleWeight:.5,minLoss:.05,surrounded:.5,km:2},routArrivalKm:1,routRepath:2,rally:30,
    aiSupply:25,aiMorale:30,aiResume:60,airIdle:.05,airShot:2,airStrike:8,airReturn:15,airRepairShare:.5 /* 基地で受けた打撃の半分を修理（ユーザー決定 2026-11-29） */,airGunAfterBombsSec:6 /* 爆弾を撃ち切ってから機銃だけで撃つ時間（仮） */, // 仮
    airBase:60, // ユーザー決定 2026-11-29
    airExitKm:3,missileRefillCost:.5}, // 盤外までの距離・補給車の消費（1発分）は仮
  // 赤外線誘導（ユーザー決定 2026-11-29）。射程・発射間隔・回避の効き・飛翔時間は仮。
  infrared:{perBody:4,damagePerBody:20,evasionFactor:.5,intervalSec:3,flightKmPerSec:2,flightSec:[.4,3],fx:'missile',air:true},
  // fireRangesKm は武器到達距離（km）の仮値。索敵距離とは独立。
  // direct / indirect:{min,max} は地上・海上、ground / air は航空の対地・対空。
  // aa は航空機以外の自動対空用、airborne は空中 W.A.S. の対地・対空。未指定・0は能力なし。
  // #522 強化歩兵を1とした強さで測った値（ユーザー決定の測り方、2026-11-27）
  // 出撃する1小隊あたりの補給値（仮）。測定対象外の支援兵科は現行値。海の艦は対象外。
  supplyWeight: {
    infantry:1,scout:1,engineer:1,commando:1,apc:1,supply:1,
    heavyInfantry:1.5,mobileAA:4,mechanicalAssault:1.5,
    // ユーザー決定（#522、2026-11-28）: 戦車6、W.A.S. 12、航空機3、自走砲・無誘導ロケット・自走対空砲4
    vehicle:6,artillery:4,guidedRocket:4,was:12,fighter:3,attack:3,supportAircraft:3
  },
  sortieLimits: {
    scales:{division:{name:'師団規模',cap:64}},supplyPerPlatoon:4, // 仮（#485）
    penaltyPerPoint:2,maxPenalty:50 // %（ユーザー決定 2026-11-18）
  },
  // 旧 range（戦闘単位）は旧データとの互換用に維持し、新しい射撃判定は fireRangesKm を使う。
  // #501 の耐久・装甲・直射武器・爆風への士気の強さはすべて仮。dmg は地点攻撃や既存の対空などに使う。
  unitTypes: {
    // 速さ（ユーザー承認 2026-11-25、値は仮）: 歩く兵科は前の約0.75倍、装甲兵員輸送車 4→3・斥候 4→3.5（装輪は道路で2.5倍）。補給部隊は野原で戦車と並ぶ 2.5→3、無誘導ロケットは自走砲と同じ 1.5→2.5（ユーザー 2026-11-25）。ほかの装軌は前のまま。
    // W.A.S. の歩きは設定の75〜125 km/h に戦闘中の0.7倍で70 km/h（3→4.7、ユーザー 2026-11-25）。航空は仕様が変わるかもしれないので前のまま（仮）。
    // ユーザー決定 2026-11-29、2026-12-02。携帯対戦車・対空ロケットは4人に1人（carriersEvery:4、対戦車と対空は別の人）で6ゲーム秒に1発。威力と一撃撃破の確率（luckyKill、仮）は4倍にして隊全体の秒間打撃を維持する。
    infantry:{name:'強化歩兵',speed:1.5,range:10,hp:160,dmg:2,armor:10,blastMorale:1,weapons:[
      {power:2,pen:15,morale:1},
      {power:40,pen:700,soft:.15,morale:1,shaped:true,fireFactor:6,luckyKill:.04,carriersEvery:4,carrierOffset:0,fx:'rocket'},
      {power:48,morale:1,air:true,airOnly:true,fireFactor:6,luckyKill:.04,carriersEvery:4,carrierOffset:2,fx:'rocket'}
    ],fireRangesKm:{direct:0.8,aa:0.5}},
    heavyInfantry:{name:'重強化歩兵',speed:1.1,range:16,hp:240 /* 1人20×12人（ユーザー決定 2026-11-29。前は200＝1人約17） */,dmg:4,armor:30,blastMorale:1,weapons:[{power:4,pen:100,morale:1.2,parallel:true} /* 20 mm 級の対装甲ライフル: 威力4・間隔1倍・貫通100（ユーザー決定 2026-11-29: 一度 威力5・間隔0.7倍にしたが、士気を含めると強すぎたので戻した。貫通は前の60から100）。parallel: 対戦車ミサイルと同時に撃つ（ユーザー決定 2026-11-29、案A。戦車には撃たない） */,{power:10,pen:2000,soft:.15,morale:1,top:true,fireFactor:10/7} /* 対戦車ミサイル: 威力10、間隔を10/7倍にして DPS は前の威力7と同じ（ユーザー決定 2026-11-29） */],fireRangesKm:{direct:4,aa:6}},
    commando:{name:'強化コマンド歩兵',speed:1.9,range:10,hp:160,dmg:2,armor:10,blastMorale:1,weapons:[
      {power:2,pen:15,morale:1},
      {power:40,pen:700,soft:.15,morale:1,shaped:true,fireFactor:6,luckyKill:.4,carriersEvery:4,carrierOffset:0,fx:'rocket'},
      {power:48,morale:1,air:true,airOnly:true,fireFactor:6,luckyKill:.4,carriersEvery:4,carrierOffset:2,fx:'rocket'}
    ],fireRangesKm:{direct:0.8,aa:0.5}},
    guidedRocket:{name:'無誘導ロケット',speed:2.5,range:30,hp:100,dmg:4,permissionOnly:true,armor:{front:300,side:50,top:40},blastMorale:.7,fireRangesKm:{indirect:{min:0,max:50}}},
    mechanicalAssault:{name:'機械化突撃兵',speed:2.2,range:10,hp:120,dmg:3,permissionOnly:true,armor:15,blastMorale:1,weapons:[
      {power:3,pen:25,morale:1},
      {power:40,pen:700,soft:.15,morale:1,shaped:true,fireFactor:6,luckyKill:.02,carriersEvery:4,carrierOffset:0,fx:'rocket'},
      {power:72,morale:1,air:true,airOnly:true,fireFactor:6,luckyKill:.02,carriersEvery:4,carrierOffset:2,fx:'rocket'}
    ],fireRangesKm:{direct:1.2,aa:0.8}},
    // 35 mm 連装機関砲1つで空も地上も撃つ（カメラによる自動計算照準。ユーザー決定 2026-11-28、耐久・直射士気軽減・威力・貫通・士気・発射間隔・回避軽減は仮）。
    // infraredIntervalFactor: 赤外線ミサイルの発射間隔の倍率。自走対空砲は1.6倍の4.8ゲーム秒（ユーザー決定 2026-11-29: 2倍にしたあと、その0.8倍）
    mobileAA:{name:'自走対空砲',infraredIntervalFactor:1.6,airMoraleFactor:.1 /* 空からの攻撃で受ける士気の減りは0.1倍（ユーザー決定 2026-11-29） */,speed:2.5,range:25,hp:120,dmg:4,armor:{front:100,side:50,top:100},blastMorale:.7 /* 直射で受ける士気の減りは他の兵科と同じ1倍（ユーザー決定 2026-11-29。前は仮の0.08） */,weapons:[{power:8,groundFactor:.5,pen:220,morale:.4,fireFactor:.2,burst:1.5,air:true,evasionFactor:.15,barrels:2}] /* 35 mm 連装: 1門4×2門で威力8（ユーザー決定 2026-11-29。barrels は見た目だけで打撃に掛けない）。前は、1回の射撃を長く（power 8、間隔0.2。上面装甲150＝対空なので上を厚く。ユーザー 2026-11-28）。耐久は1両40（小隊120）（ユーザー決定 2026-11-29。前は1両60） */,fireRangesKm:{direct:2,aa:6},infraredRangeKm:6},
    vehicle:{name:'主力戦車',speed:3,range:20,hp:250,dmg:5,armor:{front:1800,side:500,top:150,shapedFront:2200},blastMorale:.4,weapons:[{power:5,pen:100,soft:1.6,morale:1.56},{power:12,pen:1800,soft:.25,morale:1.56 /* 士気への効き1.3倍（ユーザー決定 2026-11-30。前は1.2） */,fireFactor:2 /* 主砲: 威力12・連射の速さ0.5倍（撃つ間隔2倍）・軟目標0.25（ユーザー決定 2026-11-30。前は6・1倍・0.2） */}],fireRangesKm:{direct:3,aa:1}},
    scout:{name:'斥候',speed:3.5,range:7,hp:80,dmg:1,armor:{front:200,side:60,top:40},blastMorale:.7,weapons:[{power:1,pen:20,morale:1}],fireRangesKm:{direct:0.6}},
    // ユーザー決定 2026-11-29。対戦車ミサイルは1両4発、間隔2.4ゲーム秒（仮）。主砲は対空時だけ打撃0.3倍。
    apc:{name:'装甲兵員輸送車',speed:3,range:8,hp:225,dmg:1,armor:{front:200,side:60,top:40},blastMorale:.7,missilesPerBody:4,weapons:[
      {power:3,pen:200,morale:1.2,airFactor:.3},
      {power:10,pen:2000,top:true,shaped:true,air:true,limitedAmmo:true,fireFactor:2.4,fx:'missile'}
    ],fireRangesKm:{direct:1.5,aa:1}},
    engineer:{name:'工兵',speed:2,range:7,hp:100,dmg:1,armor:{front:200,side:60,top:40},blastMorale:.7,weapons:[{power:1,pen:20,morale:1}],fireRangesKm:{direct:0.6}},
    supply:{name:'補給部隊',speed:3,range:0,hp:100,dmg:0,armor:5,blastMorale:1,fireRangesKm:{direct:0}},
    artillery:{name:'自走砲',speed:2.5,range:45,hp:100,dmg:12,armor:{front:300,side:50,top:40},blastMorale:.7,weapons:[{power:6,pen:150,morale:2}],fireRangesKm:{direct:2,indirect:{min:2,max:30}}},
    // 航空機の耐久と回避（ユーザー決定 2026-11-29）: hp は1小隊の合計。1機あたり 戦闘機20（4機）・攻撃機30（4機）・広域支援機70（1機）。回避 0.65・0.4・0.15
    fighter:{name:'戦闘機',speed:8,range:20,hp:80,evasion:.65,countermeasures:{flaresPerAircraft:5,flareDecoyChance:.7},dmg:2,maxPlatoons:1,fireRangesKm:{ground:0,air:2},infraredRangeKm:8},
    attack:{name:'攻撃機',speed:6,range:15,hp:120,evasion:.4,countermeasures:{flaresPerAircraft:5,flareDecoyChance:.7},dmg:2,maxPlatoons:1,fireRangesKm:{ground:10,air:15},
      // ユーザー決定 2026-11-29: 画像・地形照合の誘導爆弾。1機6発、1通過2発、上面へ1発30。
      // 補給消費3.4は仮。掃射込みで24発を投下すると100から18.4（飛行分を引く前）。
      bombs:{perAircraft:6,perPass:2,damagePerBody:30,supplyPerBomb:3.4,morale:1.5,fx:'guidedBomb'},
      // ユーザー決定 2026-11-29: 1通過で歩兵3〜4体。威力80・貫通80・4連射は仮。
      weapons:[{power:80,pen:80,soft:2,morale:1.5,top:true,burstsPerPass:4}]},
    supportAircraft:{name:'広域戦略支援航空機',speed:5,range:20,hp:70,evasion:.15,dmg:16,fireRangesKm:{ground:0,air:0}, // 固定射程なし。段階7の実高度・速度から投下進入を計画（索敵はsightで独立）
      countermeasures:{flaresPerAircraft:9,flareDecoyChance:.7,dircmDamageFactor:.5,initial:{flaresPerAircraft:3}}}, // ユーザー決定 2026-11-29: フレアは最大強化で9、研究前は3
    // directFirst: 直接射撃を主とする。間接射撃は地点攻撃の命令のときだけ撃ち（自動交戦・攻撃の命令・敵の自動の地点攻撃では撃たない）、
    // 攻撃の命令と NPC の助攻では直接射撃の距離まで近づく（ユーザー決定 2026-11-19）
    // 共和国（ユーザー決定 2026-11-29）。装甲と耐久は 2026-11-27 の値。
    // フレア（ユーザー決定 2026-11-29）: 戦闘機5・攻撃機5・W.A.S. 3（飛んでいる時に使い、歩いている時に補給で戻る）。そらす割合0.7
    // W.A.S. の武器の士気の倍率は3つとも0.5（ユーザー決定 2026-11-29。一度1にしてから0.5。前は88 mm 砲2・バルカン1.5・対艦ロケット1.5）
    was:{name:'陸戦型 W.A.S.',countermeasures:{flaresPerAircraft:3,flareDecoyChance:.7},speed:4.7,range:12,hp:170,dmg:2,directFirst:true,armor:{front:400,side:200,top:150},blastMorale:.7,weapons:[
      // 30 mm バルカン（ユーザー決定 2026-11-28）: 威力3・軟目標倍率なし、88 mm・対艦ロケットと同時に独自間隔で撃つ。
      {power:3,pen:200,morale:.5,air:true,parallel:true,fx:'gatling'} /* 貫通200（ユーザー決定 2026-11-29。現実の新しい30 mm 徹甲弾 約100 mm。前は280） */,
      // 88 mm 砲（ユーザー決定 2026-11-28）: 威力8。貫通900・直射間隔1.5倍（fireFactor）は仮。
      {power:8,pen:900,morale:.5,fireFactor:1.5,wasCannon:true},
      // 対艦ロケットはユーザー決定 2026-11-27。威力30（ユーザー決定 2026-11-29: 戦車に2発。戦車のアクティブ防御・爆発反応装甲の分。前は60）。
      {power:30,pen:2500,soft:.1,morale:.5,shaped:true,rounds:3,roundInterval:1,reloadSec:5,fx:'rocket'}
    ],evasion:.3,fireRangesKm:{direct:3,indirect:{min:1,max:12},aa:6,airborne:{ground:5,air:15}}}
  },
  // 地上・海上専用の仮射程（km）。既存の艦種IDを使い、宇宙側の艦種・性能は変更しない。
  navalFireRangesKm: {
    cv:{direct:8,indirect:{min:0,max:8},aa:3}, // 高速艇（モデル統合は段階6）
    ff:{direct:8,indirect:{min:0,max:8},aa:3},
    dd:{direct:24,indirect:{min:0,max:24},aa:150}, // イージス艦。150kmは発見・追尾を保証しない。
    cl:{direct:24,indirect:{min:0,max:24},aa:150},
    bb:{direct:70,indirect:{min:0,max:70},aa:6}, // レールガン（2026-11-14）。実際の値は battle/ground-naval.js の戦艦
    // 母艦・揚陸艦は未再設計。旧到達距離 (10 + ships.rng * 1.6) / 4 km を直接・間接・対空に仮置き。
    cvb:{direct:4.1,indirect:{min:0,max:4.1},aa:4.1},
    mas:{direct:3.3,indirect:{min:0,max:3.3},aa:3.3},
    masc:{direct:3.7,indirect:{min:0,max:3.7},aa:3.7}
  },
  // ユーザー決定 2026-11-12: damageScale、neutralSeconds、roadSegmentKm、timeScale、roadFactorは全て仮。
  combat: {
    aaMaxHeightKm:{mobileAA:4,default:1.5}, // 自動対空が届く対地高度（仮、ユーザー決定 2026-11-28）。
    // #511。時刻はゲーム秒。機体数と射程・電池はユーザー決定、ほかの性能は仮。
    drone: {
      name:'ドローン',airframes:3,rangeKm:15,researchRangeKm:50,batterySec:60,
      speedKmPerSecond:3,heightKm:.25,sightKm:4,   // 速さ1→3・視界の半径2→4 km（ユーザー決定 2026-12-08）
      orbitKm:.5,chargeSec:30,
      diveInterval:.25,otherHit:.1, // ユーザー決定 2026-11-27
      diveHeightKm:.05,diveOffsetKm:.025,seaAAKm:3, // 仮。落下を始める高さと手前の距離、艦の近接対空。
      replenishSec:30,replenishSupply:.5,aaHit:.5,
      weapon:{power:15,pen:800,soft:.5,morale:1,top:true}, // 自爆の威力15（ユーザー決定 2026-11-29。前は5。戦車1両に約4機）
      npcTargets:['vehicle','artillery','guidedRocket','mobileAA'],
      launchOffsetKm:[.35,.45] // 仮。承認済みの見本と同じ斥候からの前後・左右の間隔。
    },
    damageScale:1.3,mobileAAAir:2,urbanMargin:.8,townMargin:.4,mechanicalWearPerSec:.001,
    // #501 の仮値。正面は ±60°（cos 60° = 0.5）。町と森は町を優先し、停止による陣地は重ねる。
    penetration:{exponent:4,floor:.03,frontCos:.5},
    infantryCover:{
      forest:{direct:{h:.6,m:.7},blast:{h:.6,m:.85}},
      town:{direct:{h:.5,m:.55},blast:{h:.3,m:.6}},
      dug:{direct:{h:.7,m:.8},blast:{h:.5,m:.7}}
    },
    commandoCoverPower:1.5,
    // 町の守りは占領している側だけ（ユーザー決定 2026-12-08）。siteKm: 町の持ち主を決める拠点までの距離。士気の減り: 町 .4・陣地 .25（仮。前は町×陣地で .44）
    townHold:{siteKm:4,morale:.4,moraleDug:.25}
  },
  capture: { group:2, seconds:30, roadSeconds:5, neutralSeconds:.5, roadSegmentKm:3, radiusKm:2, roadWidthKm:1.25, decayPerSec:1, decayDelay:2, contestedRate:.5 }, // group: ほかの兵科は1隊 1/group 点。contestedRate: 拠点の競合中の速さ（ユーザー決定 2026-11-20）
  movement: { timeScale:1.2, roadFactor:1.5,
    // 道路の速さの倍率は足回りで分ける（ユーザー承認 2026-11-25「速さは出してもらった案でいいですよ」。値は仮）。
    // 徒歩（infantry）・二足歩行（was）1.2、装軌（vehicle・engineer）1.5、装輪（wheel＝補給部隊・地球の無誘導ロケット、scout、apc）2.5。表にない種類は roadFactor。
    road: { infantry: 1.2, was: 1.2, vehicle: 1.5, engineer: 1.5, wheel: 2.5, scout: 2.5, apc: 2.5 },
    marsh: { vehicle: 0.3, wheel: 0.3, infantry: 0.6, was: 0.6, scout: 0.3, apc: 0.3, engineer: 0.6 }, river: { vehicle: 0, wheel: 0, infantry: 0.2, was: 0.5, scout: 0.5, apc: 0.5, engineer: 0.5, air: 1 } }, // 仮の通行速度倍率
};

// 地球連合の研究完了時の最大値（ユーザー決定 2026-11-29）。
// 射程・フレアと武器の共通項目は共和国の値を引き継ぐ。
const republicGroundWas=window.WOS_GROUND_RULES.unitTypes.was;
const [wasVulcan,wasCannon,wasRocket]=republicGroundWas.weapons;
window.WOS_GROUND_RULES.earthWas={
  ...republicGroundWas,
  hp:160,armor:{front:450,side:250,top:200},evasion:.25,speed:4.2,
  flight:{speed:{cruise:10.7,low:14.6},evasion:.5}, // 速さは 4.2/4.7、回避は 0.25/0.3 を掛けて小数第1位に丸める。
  cannonMaxEvasion:.8, // 砲に対する回避の上限も 0.9 × 0.25/0.3 を小数第1位に丸める。
  weapons:[
    {...wasVulcan,name:'右前腕のチェーンガン',power:2,pen:250},
    {...wasCannon,name:'左肩の砲（口径は未定）',power:7,pen:850 /* ユーザー決定 2026-11-29: 10・1000から下げる */},
    {...wasRocket,name:'右肩の2連装ミサイル',power:20 /* ユーザー決定 2026-11-29: 25から下げる */,pen:2300,rounds:2,roundInterval:.5,reloadSec:4 /* ユーザー決定 2026-11-29: 3から4 */}
  ]
};

/* 既定の6中隊。従来の地上演習と同じ名前・兵科・順番・仮配置。 */
window.WOS_GROUND_DEFAULT_COMPANIES = [
  {name:'第1 戦車中隊',groundKind:'vehicle',band:'ground'},
  {name:'第2 強化歩兵中隊',groundKind:'infantry',band:'ground'},
  {name:'第3 重強化歩兵中隊',groundKind:'heavyInfantry',band:'ground'},
  {name:'第4 戦闘航空隊',groundKind:'fighter',band:'high'},
  {name:'第5 攻撃航空隊',groundKind:'attack',band:'low'},
  {name:'第6 陸戦型 W.A.S. 試験隊',groundKind:'was',band:'ground'}
];

let groundRuleCache=null;
const GROUND_REPUBLIC_LAND=new Set(['infantry','heavyInfantry','commando','mechanicalAssault','vehicle','apc','artillery','guidedRocket','mobileAA','scout','engineer','supply']);
const GROUND_TECH_KEYS=['power','pen','hp','armor','rof','mob','blast','volley','drone','bridge','supportAir'];
const GROUND_STRIKE_STAGE_KEY={reload:'rof',radius:'blast',burstInterval:'volley',bombsPerPass:'supportAir'};
const groundStageCache=new WeakMap(), groundRepublicCache=new WeakMap();
const groundNumericStages=new Map(),groundFixedStages=new WeakMap();
const clampGroundStage=stage=>Number.isFinite(stage)?Math.max(0,Math.min(1,stage)):1;
const groundQuantityRate=stage=>.35+.65*clampGroundStage(typeof stage==='object'&&stage?stage.power??stage.default:stage);
const groundMobilityRate=stage=>.75+.25*clampGroundStage(typeof stage==='object'&&stage?stage.mob??stage.default:stage);
function groundNormalizeStage(stage){
  if(stage&&typeof stage==='object'){
    const fallback=clampGroundStage(stage.default??0),out={};
    let allMax=true;
    for(const k of GROUND_TECH_KEYS){
      const v=clampGroundStage(stage[k]??fallback);
      out[k]=Math.round(v*1e4)/1e4;
      if(out[k]<1)allMax=false;
    }
    return allMax?1:out;
  }
  const v=Math.round(clampGroundStage(stage)*1e4)/1e4;
  if(v===1)return 1;
  let result=groundNumericStages.get(v);
  if(!result){result=Object.freeze(Object.fromEntries(GROUND_TECH_KEYS.map(k=>[k,v])));groundNumericStages.set(v,result);}
  return result;
}
function groundStageKey(s){
  return s===1?'1':GROUND_TECH_KEYS.map(k=>s[k]).join(',');
}
function groundBattleStage(){
  const cfg=typeof lastCfg==='undefined'?null:lastCfg;
  const operation=typeof op==='undefined'?null:op;
  return clampGroundStage(cfg?.groundStage??cfg?.stage??operation?.stage);
}
function groundScaleFields(spec,keys,rate){
  const out={...spec};
  for(const key of keys)if(typeof spec[key]==='number')out[key]=spec[key]*rate;
  return out;
}
function groundScaleRecord(spec,rate){
  return Object.fromEntries(Object.entries(spec).map(([key,value])=>[key,value*rate]));
}
function groundStageInitial(spec,stage,integerKeys=[],keyMap=null){
  const out={...spec};
  for(const [key,initial] of Object.entries(spec.initial||{})){
    const t=typeof stage==='object'&&stage?(stage[keyMap?.[key]??key]??stage.default??0):stage;
    const value=initial+(spec[key]-initial)*clampGroundStage(t);
    out[key]=integerKeys.includes(key)?Math.round(value):value;
  }
  return out;
}
function groundStageUnit(spec,s){
  const hpRate=groundQuantityRate(s.hp),powRate=groundQuantityRate(s.power),penRate=groundQuantityRate(s.pen);
  const armRate=groundQuantityRate(s.armor),mobRate=groundMobilityRate(s.mob);
  const out={...spec};
  if(typeof spec.hp==='number')out.hp=spec.hp*hpRate;
  if(typeof spec.dmg==='number')out.dmg=spec.dmg*powRate;
  for(const key of ['speed','evasion','cannonMaxEvasion'])if(spec[key]!=null)out[key]=spec[key]*mobRate;
  if(spec.armor!=null)out.armor=typeof spec.armor==='number'?spec.armor*armRate:groundScaleRecord(spec.armor,armRate);
  if(spec.weapons)out.weapons=spec.weapons.map(w=>{
    const nw={...w};
    if(typeof w.power==='number')nw.power=w.power*powRate;
    if(typeof w.pen==='number')nw.pen=w.pen*penRate;
    return nw;
  });
  if(spec.flight)out.flight=groundStageFlight(spec.flight,mobRate);
  if(spec.bombs)out.bombs=groundScaleFields(spec.bombs,['damagePerBody'],powRate);
  if(spec.countermeasures?.initial)out.countermeasures=groundStageInitial(spec.countermeasures,s.supportAir,['flaresPerAircraft']);
  return out;
}
function groundStageFlight(flight,rate){
  return {...groundScaleFields(flight,['evasion'],rate),speed:groundScaleRecord(flight.speed,rate)};
}
// 作戦の上書きを重ねた表から段階別の表を作る。同じ表と段階は戦闘中に共有する。
function groundStageRules(stage,base=groundRuleSet()){
  if(typeof stage==='number'){
    if(stage===1)return base;
    let stages=groundStageCache.get(base);
    if(!stages)groundStageCache.set(base,stages=new Map());
    const hit=stages.get(stage);
    if(hit)return hit;
  }
  let entry=stage&&typeof stage==='object'?groundFixedStages.get(stage):null;
  if(!entry){
    const s=groundNormalizeStage(stage);
    if(s===1)return base;
    entry={s,cacheKey:groundStageKey(s)};
    if(stage&&typeof stage==='object'&&Object.isFrozen(stage))groundFixedStages.set(stage,entry);
  }
  const {s,cacheKey}=entry;
  let stages=groundStageCache.get(base);
  if(!stages)groundStageCache.set(base,stages=new Map());
  if(stages.has(cacheKey)){
    const hit=stages.get(cacheKey);
    if(typeof stage==='number')stages.set(stage,hit);
    return hit;
  }
  const powRate=groundQuantityRate(s.power),mobRate=groundMobilityRate(s.mob),bridgeRate=groundQuantityRate(s.bridge);
  const strike={...base.strike};
  for(const [kind,spec] of Object.entries(strike)){
    if(spec?.initial)strike[kind]=groundStageInitial(spec,s,['bombsPerPass'],GROUND_STRIKE_STAGE_KEY);
  }
  if(strike.supportAircraft)strike.supportAircraft=groundScaleFields(strike.supportAircraft,['damagePerBody'],powRate);
  const rules={...base,strike,
    unitTypes:Object.fromEntries(Object.entries(base.unitTypes).map(([kind,spec])=>[kind,spec&&groundStageUnit(spec,s)])),
    earthWas:groundStageUnit(base.earthWas,s),wasFlight:groundStageFlight(base.wasFlight,mobRate),
    wasCombat:{...base.wasCombat,dogfight:groundScaleFields(base.wasCombat.dogfight,['cannonMaxEvasion'],mobRate)},
    airCombat:{...base.airCombat,cruiseKmSec:groundScaleRecord(base.airCombat.cruiseKmSec,mobRate)},
    bands:groundStageInitial(base.bands,s.rof),
    infrared:groundScaleFields(base.infrared,['damagePerBody'],powRate),
    engineering:groundScaleFields(base.engineering,['hp'],bridgeRate)
  };
  stages.set(cacheKey,rules);
  return rules;
}
const groundStageOf=f=>f?.groundTechStage!==undefined?groundNormalizeStage(f.groundTechStage):groundNormalizeStage(groundBattleStage());
const groundRulesFor=(f,base=groundRuleSet())=>groundStageRules(f?.groundTechStage===undefined?groundBattleStage():f.groundTechStage,base);
const groundRepublic=f=>(f?.side??(f?.team===1?'mars':'earth'))==='mars';
function groundDroneRangeKm(f,base=groundRuleSet()){
  const {rangeKm,researchRangeKm}=base.combat.drone,s=groundStageOf(f),t=s===1?1:s.drone;
  return rangeKm+(researchRangeKm-rangeKm)*t;
}
function groundDroneSpec(f,base=groundRuleSet()){
  const drone=base.combat.drone,s=groundStageOf(f),powT=s===1?1:s.power,penT=s===1?1:s.pen;
  return {...drone,rangeKm:groundDroneRangeKm(f,base),
    weapon:{...drone.weapon,power:drone.weapon.power*groundQuantityRate(powT)*(groundRepublic(f) ? .8 : 1),
      pen:drone.weapon.pen*groundQuantityRate(penT)}};
}
// 読み取り時は重ね直さない。setup前の確認では、作戦・地形の切替時に初期化する。
function groundRuleSet(){
  const operation=typeof op!=='undefined'?op:null;
  const id=(typeof groundTerrainId!=='undefined'&&groundTerrainId)||operation?.ground||'exercise2';
  const terrain=window.WOS_TERRAIN?.[id],overrides=operation?.groundRuleOverrides;
  if(!groundRuleCache||groundRuleCache.terrain!==terrain||groundRuleCache.id!==id||groundRuleCache.overrides!==overrides)return rebuildGroundRuleSet();
  return groundRuleCache.rules;
}
function groundUnitRules(f,rules=groundRuleSet()){
  const kind=f?.groundKind;
  const stageRules=groundRulesFor(f,rules),republic=groundRepublic(f);
  if(kind==='was'&&!republic)return stageRules.earthWas;
  const unit=stageRules.unitTypes[kind];
  if(!unit||!republic||!GROUND_REPUBLIC_LAND.has(kind))return unit;
  if(!groundRepublicCache.has(unit)){
    const scaled=groundScaleFields(unit,['hp','dmg'],.8);
    if(unit.weapons)scaled.weapons=unit.weapons.map(w=>groundScaleFields(w,['power'],.8));
    groundRepublicCache.set(unit,scaled);
  }
  return groundRepublicCache.get(unit);
}
// 陣営で変わる飛行性能。高度・遷移時間・消費などは共通の wasFlight を使う。
function groundWasFlightRules(f,rules=groundRuleSet()){
  return groundUnitRules(f,rules).flight??groundRulesFor(f,rules).wasFlight;
}
// 開始・やり直しは引数なし。天候等の変化時は、その時点の変更一式を渡す。
// オブジェクトは深く重ね、配列とnullは置換する。入力の規則・上書きは変更しない。
function rebuildGroundRuleSet(changes={}){
  const operation=typeof op!=='undefined'?op:null;
  const id=(typeof groundTerrainId!=='undefined'&&groundTerrainId)||operation?.ground||'exercise2';
  const terrain=window.WOS_TERRAIN?.[id],overrides=operation?.groundRuleOverrides;
  function merge(target,source){
    for(const [key,value] of Object.entries(source||{})){
      if(value&&typeof value==='object'&&!Array.isArray(value)){
        if(!target[key]||typeof target[key]!=='object'||Array.isArray(target[key]))target[key]={};
        merge(target[key],value);
      }else target[key]=Array.isArray(value)?JSON.parse(JSON.stringify(value)):value;
    }
    return target;
  }
  const rules=merge(merge(merge(merge({},window.WOS_GROUND_RULES),terrain?.overrides),overrides),changes);
  groundRuleCache={id,terrain,overrides,rules};
  if(typeof groundSightReset==='function')groundSightReset();
  if(typeof groundBallisticReset==='function')groundBallisticReset();
  return rules;
}
