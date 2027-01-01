export const VI_LABELS = {
  realtimeMatrix: {
    title: "Ma trận giá vàng thế giới real-time",
    alignment: "Điểm đồng thuận",
    alignmentNote: "Tỷ lệ khung có cùng hướng mô tả; không phải tín hiệu mua/bán.",
    range: "Biên độ",
    volatility: "Độ biến động",
    summary: "Nhận định tổng hợp",
    selectedSummary: "Khung đang chọn",
    currentSource: "Nguồn giá",
    chartSource: "Nguồn chart",
    cacheFallback: "Đang dùng snapshot R2 gần nhất do upstream chưa sẵn sàng.",
    loadError: "Không thể tải đồng thời 5 khung; sẽ thử lại ở lần polling kế tiếp.",
  },
  realtimeDisclaimer: "Quan sát học thuật real-time; không phải khuyến nghị đầu tư hay tín hiệu giao dịch.",
  noChart: "Chưa có candle upstream; chart local sẽ tích lũy từ giá polling.",
} as const;
