// Record the running standalone editor, without adding a demo mode to the product.
const { chromium } = require('playwright-core');
const { readFileSync, mkdirSync } = require('node:fs');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');

const evidence = 'evidence/browser';
const viewport = {width:1280,height:768};
const pause = ms => new Promise(resolve=>setTimeout(resolve,ms));

async function record() {
  mkdirSync(evidence,{recursive:true});
  const browser = await chromium.launch({channel:'chrome',headless:true});
  try {
    const recorder = await browser.newPage();
    const page = await browser.newPage({viewport,reducedMotion:'no-preference'});
    page.setDefaultTimeout(6000);
    const errors = [];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',r=>{if(/^https?:/.test(r.url())) errors.push(r.url());});
    // Give viewers time to see each completed file. Only this isolated tab is paced.
    await page.addInitScript(()=>{
      const read = File.prototype.arrayBuffer;
      File.prototype.arrayBuffer = async function() {
        await new Promise(resolve=>setTimeout(resolve,460));
        return read.call(this);
      };
    });
    await page.goto(pathToFileURL(resolve('dist/PhotoFrame-Web.html')).href);
    await page.locator('.empty-workspace').waitFor();
    await recorder.evaluate(({width,height})=>{
      const canvas=document.createElement('canvas');
      canvas.width=width; canvas.height=height+48;
      const ctx=canvas.getContext('2d',{alpha:false});
      const media=new MediaRecorder(canvas.captureStream(30),{
        mimeType:'video/mp4;codecs=avc1.4d0028',videoBitsPerSecond:6000000,
      });
      const chunks=[];
      media.ondataavailable=e=>chunks.push(e.data);
      media.onstop=()=>{
        const link=document.createElement('a');
        link.download='motion.mp4';
        link.href=URL.createObjectURL(new Blob(chunks,{type:'video/mp4'}));
        link.click();
      };
      let frame,latest=0;
      window.show=async ({data,index})=>{
        const img=new Image();
        img.src='data:image/jpeg;base64,'+data;
        await img.decode();
        if(index<=latest) return;
        latest=index;
        frame=img;
      };
      const clock=setInterval(()=>{
        if(!frame) return;
        ctx.drawImage(frame,0,0,width,height);
        ctx.fillStyle='#101113';
        ctx.fillRect(0,height,width,48);
        ctx.fillStyle='#ffcb80';ctx.font='600 16px "Malgun Gothic"';
        ctx.fillText(window.chapter,18,height+30);
        ctx.fillStyle='#b9bdc5';ctx.font='12px "Segoe UI", "Malgun Gothic"';
        const credit='Fronalpstock big.jpg  ·  Hannes Röst  ·  Wikimedia Commons  ·  CC BY-SA 3.0  ·  프레임과 문구 편집';
        ctx.fillText(credit,width-18-ctx.measureText(credit).width,height+29);
        if(media.state==='inactive') media.start();
      },1000/30);
      window.finish=()=>{clearInterval(clock); media.stop();};
    },viewport);
    const chapter = text => recorder.evaluate(label=>{window.chapter=label;},text);
    const session=await page.context().newCDPSession(page);
    let count=0;
    session.on('Page.screencastFrame',({data,sessionId})=>{
      session.send('Page.screencastFrameAck',{sessionId}).catch(()=>{});
      recorder.evaluate(payload=>window.show(payload),{data,index:++count}).catch(e=>errors.push(e.message));
    });
    const button = name => page.getByRole('button',{name,exact:true});
    const tab = name => page.getByRole('tab',{name,exact:true});
    const click = async (target,ms=650) => {
      await target.hover(); await pause(170);
      await target.click({delay:75}); await pause(ms);
    };
    await chapter('01    사진 추가    ·    시연용으로 파일 읽기 간격을 늘렸습니다.');
    await session.send('Page.startScreencast',{format:'jpeg',quality:96});
    await pause(900);
    const input=page.waitForEvent('filechooser');
    await click(button('사진 열기'),120);
    const buffer=readFileSync('src/fronalpstock.jpg');
    await (await input).setFiles([1,2,3,4].map(i=>({name:'Fronalpstock 0'+i+'.jpg',mimeType:'image/jpeg',buffer})));
    await button('Fronalpstock 01.jpg').waitFor();
    await page.locator('.workspace-loading').waitFor({state:'detached'});
    await chapter('02    사진 빼기와 되돌리기');
    await pause(600);
    await page.locator('.strip-item').last().hover();
    await click(button('Fronalpstock 04.jpg 목록에서 빼기'),1050);
    await click(button('되돌리기'),650);
    await chapter('03    프레임    ·    사진으로 비교하기');
    await pause(700);
    await click(button('사진'),950);
    await click(button('흐린 배경'),1000);
    await click(button('정보 바'),850);
    await chapter('04    표시    ·    촬영 정보와 하단 확대');
    await click(tab('표시 내용'));
    await page.getByLabel('카메라 표시 이름',{exact:true}).pressSequentially('Nikon F5',{delay:80});
    await pause(550);
    await click(page.getByLabel('카메라 표시',{exact:true}),450);
    await click(page.getByLabel('카메라 표시',{exact:true}),600);
    await page.getByLabel('원필름 이름',{exact:true}).pressSequentially('Portra 400',{delay:70});
    await pause(700);
    await click(button('글·로고'));
    await page.locator('[data-frame-input=caption]:visible').pressSequentially('SWISS ALPS',{delay:85});
    await pause(990);
    await click(button('하단 확대'),1100);
    await click(button('하단 닫기'),350);
    await chapter('05    인화    ·    전체 보기와 인화 영역');
    await click(tab('출력'));
    await click(button('4:5'),1200);
    await click(button('인화 영역'),1150);
    await click(button('전체 보기'),850);
    await click(button('원배율 1:1'),850);
    await click(button('화면에 맞추기'));
    await chapter('06    모아보기    ·    두 장 선택하고 완성본 확인');
    await click(button('사진 모아보기'));
    const checks=page.locator('.photo-gallery input[type=checkbox]');
    await click(checks.nth(1),300);await click(checks.nth(2),550);
    await click(button('선택한 완성본 모아보기'),1000);await click(button('완료'));
    await chapter('07    일괄 적용    ·    적용 전과 후에 결과 확인');
    await click(tab('프레임'));
    await click(page.getByText('내 프레임 스타일',{exact:true}));
    await click(button('프레임 일괄 적용…'),1500);
    await click(button('2장에 적용'),550);
    await click(button('적용한 2장 미리보기'),950);
    await click(button('닫기'),300);
    await click(button('적용 되돌리기'),750);
    await chapter('08    내보내기    ·    선택한 두 장과 전체 결과 비교');
    await click(button('내보내기'),1000);
    await click(button('전체 4장 · ZIP'),1050);
    await click(button('Fronalpstock 01.jpg 확대 미리보기'),900);
    await click(button('다음 사진'),800);
    await click(button('미리보기 100%'),850);
    await click(button('확대 미리보기 닫기'),450);
    await chapter('09    저장    ·    모아보기에서 선택한 두 장을 ZIP으로');
    await click(button('모아보기 선택'),650);
    await click(button('PNG'),850);
    const saving=page.waitForEvent('download');
    await click(button('ZIP 다운로드'),300);
    const zip = await saving;
    assert.equal(zip.suggestedFilename(),'PhotoFrame.zip');
    await zip.saveAs(resolve(evidence,'demo-selection.zip'));
    await pause(950);
    await session.send('Page.stopScreencast');
    await pause(200);
    const download=recorder.waitForEvent('download');
    await recorder.evaluate(()=>window.finish());
    await (await download).saveAs(resolve(evidence,'motion.mp4'));
    assert.deepEqual(errors,[]);
    console.log('Recorded',count,'browser frames');
  } finally { await browser.close(); }
}
record().catch(e=>{console.error(e);process.exitCode=1;});
