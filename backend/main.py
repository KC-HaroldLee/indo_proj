from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from typing import List, Dict, Any
import pandas as pd
import os

app = FastAPI(title="Pedestrian Accident Zone API")

# CORS 설정
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# 데이터 파일 경로 검색
def find_data_file(filename: str) -> str:
    paths = [
        os.path.join("data", filename),
        os.path.join("..", "data", filename),
        os.path.join("backend", "data", filename),
        filename
    ]
    for path in paths:
        if os.path.exists(path):
            return path
    raise FileNotFoundError(f"Cannot find {filename}")

# 데이터 전역 로드 및 캐싱
df_ped = None
regions_tree = {}

@app.on_event("startup")
def startup_event():
    global df_ped, regions_tree
    try:
        ped_path = find_data_file("19_24_pedstrians.csv")
        
        # 1. 사고다발지역 데이터 로드
        df_ped = pd.read_csv(ped_path, encoding='utf-8')
        
        # 시도명 표준화 매핑
        sido_map = {
            '서울': '서울특별시',
            '부산': '부산광역시',
            '대구': '대구광역시',
            '인천': '인천광역시',
            '광주': '광주광역시',
            '대전': '대전광역시',
            '울산': '울산광역시',
            '경기': '경기도',
            '강원': '강원도',
            '충북': '충청북도',
            '충남': '충청남도',
            '전북': '전라북도',
            '전남': '전라남도',
            '경북': '경상북도',
            '경남': '경상남도',
            '제주': '제주특별자치도'
        }
        
        # 결측값 및 타입 처리
        df_ped['상세'] = df_ped['상세'].fillna(0).astype(int).astype(str)
        df_ped['시도'] = df_ped['시도'].fillna("").astype(str).str.strip()
        df_ped['시도'] = df_ped['시도'].replace(sido_map)
        df_ped['시군구'] = df_ped['시군구'].fillna("").astype(str).str.strip()
        
        # 2. 계층형 지역 트리 구성
        for (sido, sigungu, detail), _ in df_ped.groupby(['시도', '시군구', '상세']):
            if not sido or not sigungu:
                continue
            if sido not in regions_tree:
                regions_tree[sido] = {}
            if sigungu not in regions_tree[sido]:
                regions_tree[sido][sigungu] = []
            if detail not in regions_tree[sido][sigungu]:
                regions_tree[sido][sigungu].append(detail)
        
        # 상세 값 정렬 (숫자 기준 정렬)
        for sido in regions_tree:
            for sigungu in regions_tree[sido]:
                regions_tree[sido][sigungu] = sorted(regions_tree[sido][sigungu], key=lambda x: int(x) if x.isdigit() else 999)

        # 3. 행정구역 순서대로 시도 정렬 (서울이 가장 앞에 오도록)
        admin_sido_order = [
            '서울특별시', '부산광역시', '대구광역시', '인천광역시', '광주광역시', '대전광역시', '울산광역시', '세종특별자치시',
            '경기도', '강원도', '충청북도', '충청남도', '전라북도', '전라남도', '경상북도', '경상남도', '제주특별자치도'
        ]
        sorted_tree = {}
        for sido in admin_sido_order:
            if sido in regions_tree:
                sorted_tree[sido] = regions_tree[sido]
        for sido in regions_tree:
            if sido not in sorted_tree:
                sorted_tree[sido] = regions_tree[sido]
        
        regions_tree = sorted_tree

        print("Successfully loaded CSV data and cached regions.")
    except Exception as e:
        print(f"Error loading CSV files: {e}")

@app.get("/api/regions")
def get_regions():
    """
    계층형 시도 -> 시군구 -> 상세 트리 데이터를 반환합니다.
    """
    return regions_tree

@app.get("/api/pedestrians")
def get_pedestrians(
    sido: str = Query(None, description="시도 필터 (예: 서울특별시)"),
    gugun: str = Query(None, description="시군구 필터 (예: 종로구)"),
    detail: str = Query(None, description="상세 순번 필터 (예: 1)")
):
    """
    필터링 조건에 맞는 사고다발지역 목록을 반환합니다.
    """
    if df_ped is None:
        raise HTTPException(status_code=503, detail="Data is loading or not available.")
    
    filtered = df_ped.copy()
    
    if sido:
        filtered = filtered[filtered['시도'] == sido.strip()]
    if gugun:
        filtered = filtered[filtered['시군구'] == gugun.strip()]
    if detail:
        filtered = filtered[filtered['상세'] == detail.strip()]
        
    # JSON 직렬화를 위해 DataFrame을 dict 리스트로 변환
    records = filtered.to_dict(orient='records')
    # NaN 값 처리 (JSON 표준은 NaN을 지원하지 않으므로 None으로 변환)
    for record in records:
        for key, val in record.items():
            if pd.isna(val):
                record[key] = None
                
    return records

@app.get("/api/health")
def health_check():
    return {"status": "ok", "loaded_pedestrians": len(df_ped) if df_ped is not None else 0}
