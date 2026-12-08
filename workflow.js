// Explicit, revisable client-declared workload. Counts observed browser operations, never model reasoning.
export const WORKFLOW_TOOLS=Object.freeze(["manage_workflow","report_analysis_stage"]);
const MAX_ESTIMATE=10000;
function title(v){if(typeof v!=="string"||v.length>80||!v.trim())throw Error("Task label must contain 1–80 characters");return v.replace(/[\x00-\x1f\x7f]/g," ").trim().slice(0,80)}
function estimate(v){if(!Number.isInteger(v)||v<1||v>MAX_ESTIMATE)throw Error("Estimated total must be an integer from 1 to 10000");return v}
export class Workflow {
 constructor(render=()=>{}){this.render=render;this.reset()}
 reset(){this.plan=null;this.inflight=null;this.connected=false;this.emit()}
 emit(){this.render(this.snapshot())}
 link(connected){this.connected=connected;if(!connected&&this.inflight){this.inflight=null;if(this.plan?.status==="active")this.plan.interrupted++}this.emit()}
 clear(){this.plan=null;this.inflight=null;this.emit()}
 checkpoint(){return this.plan?{...this.plan,interrupted:this.plan.interrupted+(this.inflight?1:0)}:null}
 restore(p){this.inflight=null;this.plan=p&&["active","finished","canceled"].includes(p.status)&&Number.isInteger(p.estimated_total)&&p.estimated_total>0&&Number.isInteger(p.finished)&&p.finished>=0&&p.finished<=p.estimated_total?{...p}:null;this.emit()}
 snapshot(){
  const p=this.plan;if(!p)return {status:this.connected?"idle":"offline",estimated_total:null,finished:0,succeeded:0,failed:0,interrupted:0,progress_percent:null};
  const reached=p.finished>=p.estimated_total,active=p.status==="active",status=active?(!this.connected?"paused":this.inflight?"running":reached?"estimate_reached":"waiting"):p.status;
  return {...p,status,current_operation:this.inflight?.name??null,progress_percent:Math.min(100,Math.floor(100*p.finished/p.estimated_total)),estimate_reached:reached,remaining_estimate:Math.max(0,p.estimated_total-p.finished)};
 }
 command(a){
  if(!this.connected)throw Error("MCP connection required");
  const op=a?.action;
  if(op==="status")return this.snapshot();
  if(op==="start"){
   if(this.plan?.status==="active")throw Error("A workflow is already active; revise or finish/cancel first");
   const task=title(a.task),total=estimate(a.estimated_total);
   this.inflight=null;this.plan={task,estimated_total:total,finished:0,succeeded:0,failed:0,interrupted:0,revisions:0,status:"active",last_operation:null,next_operation:a.next_operation===undefined?null:title(a.next_operation)};
  }else{
   if(!this.plan||this.plan.status!=="active")throw Error("No active workflow");
   if(op==="revise"){
    const total=a.estimated_total===undefined?this.plan.estimated_total:estimate(a.estimated_total);
    const task=a.task===undefined?this.plan.task:title(a.task);
    const next=a.next_operation===undefined?this.plan.next_operation:a.next_operation===""?null:title(a.next_operation);
    if(total<this.plan.finished)throw Error("Estimate cannot be smaller than finished operations");
    this.plan={...this.plan,task,estimated_total:total,next_operation:next,revisions:this.plan.revisions+1};
   }else if(op==="finish"||op==="cancel"){
    this.plan.status=op==="finish"?"finished":"canceled";this.plan.next_operation=null;this.inflight=null;
   }else throw Error("Unknown workflow action");
  }
  this.emit();return this.snapshot();
 }
 begin(id,name){
  if(!this.connected||this.plan?.status!=="active"||WORKFLOW_TOOLS.includes(name))return;
  if(this.inflight&&this.inflight.id!==id)this.plan.interrupted++;
  this.inflight={id,name};this.plan.next_operation=null;this.emit();
 }
 end(id,ok){
  if(this.plan?.status!=="active"||this.inflight?.id!==id)return;
  this.plan.finished++;this.plan[ok?"succeeded":"failed"]++;this.plan.last_operation=this.inflight.name;this.inflight=null;this.emit();
 }
}
