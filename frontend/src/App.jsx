import React, { useState, useEffect, useRef } from 'react'
import './App.css'

function App() {
  const [appKey, setAppKey] = useState(() => localStorage.getItem('kakao_appkey') || '')
  const [keyInput, setKeyInput] = useState('')
  const [mapLoaded, setMapLoaded] = useState(false)
  const [regionsTree, setRegionsTree] = useState({})
  
  // 드롭다운 상태
  const [selectedSido, setSelectedSido] = useState('')
  const [selectedGugun, setSelectedGugun] = useState('')
  const [selectedDetail, setSelectedDetail] = useState('')
  
  // 데이터 상태
  const [pedestrians, setPedestrians] = useState([])
  const [selectedFid, setSelectedFid] = useState(null)
  const [isLoading, setIsLoading] = useState(false)

  // 카카오 맵 객체 관련 Ref
  const mapRef = useRef(null)
  const markersRef = useRef([])
  const circlesRef = useRef([])
  const overlaysRef = useRef({}) // { fid: customOverlay }

  // 1. 초기 실행 시 지역 목록 로드 및 로컬스토리지 키 확인
  useEffect(() => {
    fetchRegions()
    if (appKey) {
      loadKakaoMapsSdk(appKey)
    }
  }, [])

  // 2. 지역 목록 Fetch
  const fetchRegions = async () => {
    try {
      const res = await fetch('/api/regions')
      if (res.ok) {
        const data = await res.json()
        setRegionsTree(data)
      }
    } catch (err) {
      console.error('Failed to fetch regions:', err)
    }
  }

  // 3. 카카오 맵 SDK 동적 로드
  const loadKakaoMapsSdk = (key) => {
    // 기존 스크립트가 있다면 제거
    const oldScript = document.getElementById('kakao-maps-sdk')
    if (oldScript) oldScript.remove()

    setMapLoaded(false)
    
    const script = document.createElement('script')
    script.id = 'kakao-maps-sdk'
    script.src = `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${key}&autoload=false`
    script.async = true
    script.onload = () => {
      window.kakao.maps.load(() => {
        setMapLoaded(true)
        localStorage.setItem('kakao_appkey', key)
      })
    }
    script.onerror = () => {
      alert('카카오 지도 SDK 로드에 실패했습니다. API 키를 확인해주세요.')
      localStorage.removeItem('kakao_appkey')
    }
    document.head.appendChild(script)
  }

  // API Key 등록 핸들러
  const handleKeySubmit = (e) => {
    e.preventDefault()
    if (keyInput.trim()) {
      setAppKey(keyInput.trim())
      loadKakaoMapsSdk(keyInput.trim())
    }
  }

  // API Key 재등록/수정
  const handleResetKey = () => {
    if (window.confirm('API 키를 재설정하시겠습니까?')) {
      setAppKey('')
      setMapLoaded(false)
      localStorage.removeItem('kakao_appkey')
    }
  }

  // 4. 지도 영역 생성 및 초기화
  useEffect(() => {
    if (!mapLoaded) return

    const container = document.getElementById('map')
    if (!container) return

    // 서울시청 부근을 기본 중심점으로 설정
    const options = {
      center: new window.kakao.maps.LatLng(37.566826, 126.9786567),
      level: 5
    }

    const mapInstance = new window.kakao.maps.Map(container, options)
    mapRef.current = mapInstance

    // 줌 컨트롤러 추가
    const zoomControl = new window.kakao.maps.ZoomControl()
    mapInstance.addControl(zoomControl, window.kakao.maps.ControlPosition.RIGHT)
  }, [mapLoaded])

  // 5. 드롭다운 변경 핸들러
  const handleSidoChange = (e) => {
    setSelectedSido(e.target.value)
    setSelectedGugun('')
    setSelectedDetail('')
    setPedestrians([])
    setSelectedFid(null)
  }

  const handleGugunChange = (e) => {
    setSelectedGugun(e.target.value)
    setSelectedDetail('')
    setPedestrians([])
    setSelectedFid(null)
  }

  const handleDetailChange = (e) => {
    setSelectedDetail(e.target.value)
    setSelectedFid(null)
  }

  // 6. 필터 상태 변경 시 데이터 Fetch
  useEffect(() => {
    if (!selectedSido) return
    fetchData()
  }, [selectedSido, selectedGugun, selectedDetail])

  const fetchData = async () => {
    setIsLoading(true)
    try {
      // 보행자 사고다발지 데이터 가져오기
      let pedUrl = `/api/pedestrians?sido=${encodeURIComponent(selectedSido)}`
      if (selectedGugun) {
        pedUrl += `&gugun=${encodeURIComponent(selectedGugun)}`
      }
      if (selectedDetail) {
        pedUrl += `&detail=${encodeURIComponent(selectedDetail)}`
      }
      
      const pedRes = await fetch(pedUrl)
      if (!pedRes.ok) throw new Error('Failed to fetch pedestrian data')
      const pedData = await pedRes.json()
      setPedestrians(pedData)

    } catch (err) {
      console.error(err)
      alert('데이터를 가져오는 중 오류가 발생했습니다.')
    } finally {
      setIsLoading(false)
    }
  }

  // 7. 데이터가 변경되면 지도 위에 마커 및 원(Circle) 그리기
  useEffect(() => {
    if (!mapRef.current || !mapLoaded) return

    // 기존의 마커, 원(Circle), 오버레이 모두 제거
    markersRef.current.forEach(m => m.setMap(null))
    circlesRef.current.forEach(c => c.setMap(null))
    Object.values(overlaysRef.current).forEach(o => o.setMap(null))
    
    markersRef.current = []
    circlesRef.current = []
    overlaysRef.current = {}

    if (pedestrians.length === 0) return

    const bounds = new window.kakao.maps.LatLngBounds()

    pedestrians.forEach((ped) => {
      const position = new window.kakao.maps.LatLng(ped.위도, ped.경도)
      bounds.extend(position)

      // 마커 생성
      const marker = new window.kakao.maps.Marker({
        map: mapRef.current,
        position: position,
        title: ped.지점명
      })
      markersRef.current.push(marker)

      // 커스텀 오버레이(상세 팝업) 엘리먼트 생성
      const overlayContent = document.createElement('div')
      overlayContent.className = 'custom-overlay'
      overlayContent.innerHTML = `
        <button class="overlay-close">&times;</button>
        <h5>${ped.지점명}</h5>
        <p>사고건수: <strong>${ped.사고건수}건</strong></p>
        <p>사상자수: <strong>${ped.사상자수}명</strong> (사망: ${ped.사망자수}, 중상: ${ped.중상자수})</p>
        <p style="font-size:0.75rem;color:#9ca3af;margin-top:6px;">FID: ${ped.사고다발지fid}</p>
      `

      // 닫기 버튼 이벤트 처리
      overlayContent.querySelector('.overlay-close').onclick = (e) => {
        e.stopPropagation()
        overlay.setMap(null)
        setSelectedFid(null)
      }

      const overlay = new window.kakao.maps.CustomOverlay({
        content: overlayContent,
        position: position,
        xAnchor: 0.5,
        yAnchor: 1.0,
        zIndex: 3
      })
      overlaysRef.current[ped.사고다발지fid] = overlay

      // 마커 클릭 이벤트
      window.kakao.maps.event.addListener(marker, 'click', () => {
        // 모든 다른 오버레이 닫기
        Object.values(overlaysRef.current).forEach(o => o.setMap(null))
        overlay.setMap(mapRef.current)
        setSelectedFid(ped.사고다발지fid)
        mapRef.current.panTo(position)
      })

      // 중심점 기준의 반경 200m 원 그리기
      const circle = new window.kakao.maps.Circle({
        map: mapRef.current,
        center: position,
        radius: 200, // 200m 반경
        strokeWeight: 3,
        strokeColor: '#ef4444',
        strokeOpacity: 0.8,
        fillColor: '#ef4444',
        fillOpacity: 0.15
      })
      circlesRef.current.push(circle)

      // 원 클릭 시 마커 클릭 이벤트 트리거
      window.kakao.maps.event.addListener(circle, 'click', () => {
        Object.values(overlaysRef.current).forEach(o => o.setMap(null))
        overlay.setMap(mapRef.current)
        setSelectedFid(ped.사고다발지fid)
        mapRef.current.panTo(position)
      })
    })

    // 경계 영역에 맞춰 지도 크기 조정
    mapRef.current.setBounds(bounds)

  }, [pedestrians, mapLoaded])

  // 8. 사이드바 카드 클릭 시 지도 포커싱 및 팝업 띄우기
  const handleCardClick = (ped) => {
    setSelectedFid(ped.사고다발지fid)
    if (!mapRef.current) return

    const position = new window.kakao.maps.LatLng(ped.위도, ped.경도)
    mapRef.current.panTo(position)
    mapRef.current.setLevel(4)

    // 기존의 오버레이 전부 닫고 선택한 오버레이 열기
    Object.values(overlaysRef.current).forEach(o => o.setMap(null))
    if (overlaysRef.current[ped.사고다발지fid]) {
      overlaysRef.current[ped.사고다발지fid].setMap(mapRef.current)
    }
  }

  // 드롭다운에 채울 목록 파싱
  const sidos = Object.keys(regionsTree)
  const guguns = selectedSido ? Object.keys(regionsTree[selectedSido] || {}) : []
  const details = (selectedSido && selectedGugun) ? (regionsTree[selectedSido][selectedGugun] || []) : []

  // 통계 계산
  const totalAccidents = pedestrians.reduce((sum, p) => sum + (p.사고건수 || 0), 0)
  const totalCasualties = pedestrians.reduce((sum, p) => sum + (p.사상자수 || 0), 0)
  const totalDeaths = pedestrians.reduce((sum, p) => sum + (p.사망자수 || 0), 0)
  const totalSevereInjuries = pedestrians.reduce((sum, p) => sum + (p.중상자수 || 0), 0)

  return (
    <div className="dashboard-container">
      {/* 사이드바 영역 */}
      <div className="sidebar">
        <div className="sidebar-header">
          <h1>🚸 보행사고다발지 시각화</h1>
          <p>보행자 사고 데이터를 지도상에서 분석합니다.</p>
          <div className="source-info" style={{ marginTop: '10px', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
            데이터 출처: <a href="https://opendata.koroad.or.kr/api/selectPedstriansDataSet.do" target="_blank" rel="noopener noreferrer" style={{ color: '#60a5fa', textDecoration: 'none', fontWeight: 500 }}>도로교통공단 OpenData</a>
          </div>
        </div>

        {/* 카카오 API 키 미등록 시 표시되는 레이아웃 */}
        {!appKey ? (
          <form className="apikey-box" onSubmit={handleKeySubmit}>
            <strong>카카오 지도 API 키 입력 필요</strong>
            <p style={{ margin: '0 0 10px 0', fontSize: '0.8rem', color: '#9ca3af' }}>
              Kakao Developers에서 발급받은 JavaScript 키를 등록해야 지도를 로드할 수 있습니다.
            </p>
            <input
              type="text"
              placeholder="JavaScript App Key 입력 후 Enter"
              value={keyInput}
              onChange={(e) => setKeyInput(e.target.value)}
            />
          </form>
        ) : (
          <div className="apikey-box loaded">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong>카카오 지도 연동 중</strong>
              <button 
                onClick={handleResetKey} 
                style={{ 
                  background: 'none', 
                  border: 'none', 
                  color: '#60a5fa', 
                  cursor: 'pointer', 
                  fontSize: '0.75rem',
                  padding: 0 
                }}
              >
                키 변경
              </button>
            </div>
            <p style={{ margin: '4px 0 0 0', fontSize: '0.75rem', color: '#10b981' }}>
              API Key가 브라우저에 등록되었습니다.
            </p>
          </div>
        )}

        {/* 지역 필터 영역 */}
        <div className="filters-section">
          <div className="filter-group">
            <label>시도</label>
            <select value={selectedSido} onChange={handleSidoChange}>
              <option value="">시도 선택</option>
              {sidos.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>

          <div className="filter-group">
            <label>시군구</label>
            <select 
              value={selectedGugun} 
              onChange={handleGugunChange}
              disabled={!selectedSido}
            >
              <option value="">전체 (모두 보기)</option>
              {guguns.map(g => <option key={g} value={g}>{g}</option>)}
            </select>
          </div>

          <div className="filter-group">
            <label>상세 순번 (선택)</label>
            <select 
              value={selectedDetail} 
              onChange={handleDetailChange}
              disabled={!selectedGugun}
            >
              <option value="">전체 (모두 보기)</option>
              {details.map(d => <option key={d} value={d}>{d}</option>)}
            </select>
          </div>
        </div>

        {/* 통계 요약 피드백 */}
        {pedestrians.length > 0 && (
          <div className="stats-summary">
            <h3>📊 검색 지역 누적 통계</h3>
            <div className="stats-grid">
              <div className="stat-card warning">
                <span className="label">사고 건수</span>
                <span className="value">{totalAccidents}건</span>
              </div>
              <div className="stat-card danger">
                <span className="label">총 사상자수</span>
                <span className="value">{totalCasualties}명</span>
              </div>
              <div className="stat-card danger">
                <span className="label">사망자 수</span>
                <span className="value">{totalDeaths}명</span>
              </div>
              <div className="stat-card">
                <span className="label">중상자 수</span>
                <span className="value">{totalSevereInjuries}명</span>
              </div>
            </div>
          </div>
        )}

        {/* 사고다발지역 리스트 */}
        <div className="zone-list-container">
          <div className="zone-list-title">사고다발지역 ({pedestrians.length}곳)</div>
          
          {isLoading ? (
            <div className="empty-state">
              <p>데이터 로딩 중...</p>
            </div>
          ) : pedestrians.length > 0 ? (
            pedestrians.map((ped) => (
              <div 
                key={ped.사고다발지fid} 
                className={`zone-card ${selectedFid === ped.사고다발지fid ? 'active' : ''}`}
                onClick={() => handleCardClick(ped)}
              >
                <h4>{ped.지점명}</h4>
                <div className="zone-badges">
                  <span className="badge danger">사고 {ped.사고건수}건</span>
                  <span className="badge warning">사망 {ped.사망자수}명</span>
                  <span className="badge muted">사상 {ped.사상자수}명</span>
                </div>
                <div className="zone-card-meta">
                  <span>중상: {ped.중상자수} | 경상: {ped.경상자수}</span>
                  <span>FID: {ped.사고다발지fid}</span>
                </div>
              </div>
            ))
          ) : (
            <div className="empty-state">
              <svg fill="none" viewBox="0 0 24 24" strokeWidth="1.5">
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 10.5a3 3 0 11-6 0 3 3 0 016 0z" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 10.5c0 7.142-7.5 11.25-7.5 11.25s-7.5-4.108-7.5-11.25gC4.5 5.224 8.86 1 12 1s7.5 4.224 7.5 9.5z" />
              </svg>
              <p>시도를 선택하면<br/>해당 지역의 사고다발지가 노출됩니다.</p>
            </div>
          )}
        </div>
      </div>

      {/* 우측 지도 영역 */}
      <div className="map-container-area">
        {!mapLoaded && (
          <div 
            style={{ 
              position: 'absolute', 
              top: 0, left: 0, right: 0, bottom: 0, 
              backgroundColor: 'rgba(11, 15, 25, 0.9)', 
              display: 'flex', 
              flexDirection: 'column',
              alignItems: 'center', 
              justifyContent: 'center', 
              color: '#9ca3af',
              zIndex: 5 
            }}
          >
            <h2>🗺️ 지도가 아직 로드되지 않았습니다.</h2>
            <p>좌측 사이드바에서 카카오 지도 API 키를 올바르게 입력해주세요.</p>
          </div>
        )}
        <div id="map"></div>
      </div>
    </div>
  )
}

export default App
