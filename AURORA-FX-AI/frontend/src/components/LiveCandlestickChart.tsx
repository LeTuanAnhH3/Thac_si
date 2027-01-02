import { useEffect,useMemo,useRef,useState } from "react";
import { CandlestickSeries,ColorType,createChart,LineStyle,LineSeries,type IChartApi,type IPriceLine,type ISeriesApi } from "lightweight-charts";

type Candle={timestamp:number;open:number;high:number;low:number;close:number;volume?:number};
const valid=(v:unknown):v is number=>typeof v==="number"&&Number.isFinite(v)&&v>0;
const mergeCandles=(previous:Candle[],incoming:Candle[])=>{
 const map=new Map<number,Candle>();
 previous.forEach(c=>map.set(c.timestamp,c));
 incoming.forEach(c=>map.set(c.timestamp,c));
 return [...map.values()].sort((a,b)=>a.timestamp-b.timestamp).slice(-5000);
};

export function LiveCandlestickChart({candles,currentPrice,timeframe}:{candles:Candle[];currentPrice:number|null;timeframe:string}){
 const container=useRef<HTMLDivElement|null>(null);
 const chartRef=useRef<IChartApi|null>(null);
 const candleRef=useRef<ISeriesApi<"Candlestick">|null>(null);
 const lineRef=useRef<ISeriesApi<"Line">|null>(null);
 const priceLineRef=useRef<IPriceLine|null>(null);
 const lastTimeframe=useRef<string|null>(null);
 const [data,setData]=useState<Candle[]>([]);
 const incomingKey=useMemo(()=>JSON.stringify(candles.map(c=>[c.timestamp,c.open,c.high,c.low,c.close]).slice(-5000)),[candles]);
 const incoming=useMemo(()=>Array.isArray(candles)?candles.filter(c=>valid(c.open)&&valid(c.high)&&valid(c.low)&&valid(c.close)&&c.high>=c.low&&c.low<=c.open&&c.open<=c.high&&c.low<=c.close&&c.close<=c.high):[],[incomingKey]);
 useEffect(()=>{
  if(lastTimeframe.current!==timeframe){lastTimeframe.current=timeframe;setData(incoming);return}
  setData(p=>mergeCandles(p,incoming));
 },[timeframe,incomingKey]);
 useEffect(()=>{
  if(!container.current)return;
  const chart=createChart(container.current,{width:container.current.clientWidth,height:320,layout:{background:{type:ColorType.Solid,color:"#0d1118"},textColor:"#8994a5"},grid:{vertLines:{color:"#202735"},horzLines:{color:"#202735"}},rightPriceScale:{visible:true,borderVisible:true,scaleMargins:{top:.1,bottom:.1}},timeScale:{timeVisible:true,rightOffset:5,barSpacing:7,borderVisible:false},crosshair:{mode:0},localization:{priceFormatter:(v:number)=>v.toFixed(2)}});
  const candle=chart.addSeries(CandlestickSeries,{upColor:"#63e6be",downColor:"#ff6b72",wickUpColor:"#63e6be",wickDownColor:"#ff6b72",borderVisible:false,priceScaleId:"right",lastValueVisible:true,priceLineVisible:true,priceLineColor:"#55dcff",priceLineWidth:1,priceLineStyle:LineStyle.Solid});
  const line=chart.addSeries(LineSeries,{color:"#55dcff",lineWidth:1,lineStyle:LineStyle.Dashed,priceLineVisible:false,lastValueVisible:false,priceScaleId:"right"});
  chartRef.current=chart;candleRef.current=candle;lineRef.current=line;
  const resize=()=>chart.applyOptions({width:container.current?.clientWidth??600});
  window.addEventListener("resize",resize);
  return()=>{window.removeEventListener("resize",resize);chart.remove();chartRef.current=null;candleRef.current=null;lineRef.current=null};
 },[]);
 useEffect(()=>{
  const candle=candleRef.current,line=lineRef.current;if(!candle||!line)return;
  candle.setData(data.map(c=>({time:c.timestamp as any,open:c.open,high:c.high,low:c.low,close:c.close})));
  line.setData(data.map(c=>({time:c.timestamp as any,value:c.close})));
  chartRef.current?.timeScale().fitContent();
 },[data]);
 useEffect(()=>{
  const candle=candleRef.current;if(!candle||!valid(currentPrice))return;
  if(priceLineRef.current)candle.removePriceLine(priceLineRef.current);
  const close=data[data.length-1]?.close;
  if(!valid(close)||Math.abs(currentPrice-close)<.01){priceLineRef.current=null;return}
  priceLineRef.current=candle.createPriceLine({price:currentPrice,color:"#f7c95c",lineWidth:1,lineStyle:LineStyle.Dashed,axisLabelVisible:true,title:"SPOT"});
  },[currentPrice,data]);
 if(!incoming.length)return <div className="chart-empty">CHƯA CÓ NẾN OHLC HỢP LỆ</div>;
 return <div ref={container} className="live-candle-chart" aria-label="TradingView-style OHLC chart" />;
}
