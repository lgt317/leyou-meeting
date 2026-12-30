// The 16 kHz AudioContext resamples the microphone. Only send mono frames
// to this tab. Never copy the microphone to the (silent) output channel.
class CallMicrophone extends AudioWorkletProcessor {
  constructor(){
    super()
    this.frame=new Int16Array(320)
    this.used=0
    this.port.onmessage=({data})=>{this.gate=data;this.used=0}
  }
  process(inputs){
    const input=inputs[0]?.[0]
    if(!this.gate||!input)return true
    for(const sample of input){
      this.frame[this.used++]=Math.round(Math.min(1,Math.max(-1,sample))*32767)
      if(this.used===320){
        this.port.postMessage({gate:this.gate,frame:this.frame})
        this.used=0
      }
    }
    return true
  }
}
registerProcessor('call-microphone',CallMicrophone)
