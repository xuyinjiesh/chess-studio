import {afterEach,describe,expect,it,vi} from 'vitest';
import {asVisual,VISUAL_CODE} from './visual';
import {generatePieceRule,generateProject} from './ai';
import {TEMPLATES} from './templates';
const settings={endpoint:'https://example.com/v1/',model:'test-model',key:'test-key'};
afterEach(()=>vi.unstubAllGlobals());
describe('AI generation contract',()=>{
  it('sends the schema to the configured provider and validates the proposal',async()=>{
    const mock=vi.fn().mockResolvedValue(new Response(JSON.stringify({choices:[{message:{content:'```json\n'+JSON.stringify(TEMPLATES[3])+'\n```'}}]}),{status:200}));
    vi.stubGlobal('fetch',mock);
    const result=await generateProject('设计井字棋',TEMPLATES[0],settings,new AbortController().signal);
    expect(result.name).toBe('井字棋');expect(mock.mock.calls[0][0]).toBe('https://example.com/v1/chat/completions');
    const options=mock.mock.calls[0][1];expect(options.headers.Authorization).toBe('Bearer test-key');expect(JSON.parse(options.body).model).toBe('test-model');
    const instruction=JSON.parse(options.body).messages[0].content;expect(instruction).toContain('getLegalMoves');expect(instruction).toContain('evaluate');expect(instruction).toContain('额外回合');
  });
  it('rejects malformed generated project data without applying it',async()=>{vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response(JSON.stringify({choices:[{message:{content:'{"version":1,"name":"broken"}'}}]}))));await expect(generateProject('test',TEMPLATES[0],settings,new AbortController().signal)).rejects.toThrow('校验');});
  it('surfaces provider errors and propagates cancellation',async()=>{vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response(JSON.stringify({error:{message:'Invalid API key'}}),{status:401})));await expect(generateProject('test',TEMPLATES[0],settings,new AbortController().signal)).rejects.toThrow('401');const controller=new AbortController();controller.abort();vi.stubGlobal('fetch',vi.fn().mockRejectedValue(new DOMException('Aborted','AbortError')));await expect(generateProject('test',TEMPLATES[0],settings,controller.signal)).rejects.toHaveProperty('name','AbortError');});
  it('rejects non-http endpoints before a request',async()=>{const mock=vi.fn();vi.stubGlobal('fetch',mock);await expect(generateProject('test',TEMPLATES[0],{...settings,endpoint:'file:///tmp/api'},new AbortController().signal)).rejects.toThrow('HTTP');expect(mock).not.toHaveBeenCalled();});
});

describe('visual AI collaboration',()=>{
  function reply(content:unknown) {
    const mock=vi.fn().mockResolvedValue(new Response(JSON.stringify({choices:[{message:{content:JSON.stringify(content)}}]})));
    vi.stubGlobal('fetch',mock);
    return mock;
  }
  const signal=new AbortController().signal;
  it('supports optional boxes and capture conversion in generated projects',async()=>{
    const project=asVisual(TEMPLATES[0]);
    const mock=reply({...project,ui:{...project.ui,handSides:['black']},rules:{...project.rules,visual:{...project.rules.visual,captureToHand:true}}});
    const next=await generateProject('仅黑方吃子后转入手牌',project,settings,signal);
    const instruction=JSON.parse(mock.mock.calls[0][1].body).messages[0].content;
    expect(instruction).toContain('captureToHand');
    expect(instruction).toContain('ui.handSides');
    expect(next.ui.handSides).toEqual(['black']);
    expect(next.rules.visual?.captureToHand).toBe(true);
    expect(next.rules.code).toBe(VISUAL_CODE);
  });
  it('limits a piece proposal to one rule and does not send executable code',async()=>{
    const project=asVisual(TEMPLATES[0]);
    const original=structuredClone(project);
    const mock=reply({...project.rules.visual!.pieces.n,mode:'none',code:'ignored'});
    const next=await generatePieceRule('马不能吃子',project,'n',settings,signal);
    expect(project).toEqual(original);
    original.rules.visual!.pieces.n.mode='none';
    expect(next).toEqual(original);
    const request=mock.mock.calls[0][1].body;
    expect(request).not.toContain('function visualGame');
    expect(request).not.toContain(settings.key);
  });
  it('preserves compound moves on an unrelated AI edit',async()=>{
    const project=asVisual(TEMPLATES[0]);
    const k=project.rules.visual!.pieces.k;
    reply({...k,specials:undefined,mode:'none'});
    const next=await generatePieceRule('王不能吃子',project,'k',settings,signal);
    expect(next.rules.visual!.pieces.k.specials).toEqual(k.specials);
    expect(next.rules.visual!.match).toEqual(project.rules.visual!.match);
  });
  it('rejects invalid trigger references and uses the built-in runtime for visual projects',async()=>{
    const project=asVisual(TEMPLATES[0]);
    reply({...project.rules.visual!.pieces.n,events:[{when:'enter',region:'absent',effect:'win'}]});
    await expect(generatePieceRule('test',project,'n',settings,signal)).rejects.toThrow(/区域/);
    reply({...project,rules:{...project.rules,code:'untrusted model output'}});
    const next=await generateProject('test',project,settings,signal);
    expect(next.rules.code).toBe(VISUAL_CODE);
  });
});
