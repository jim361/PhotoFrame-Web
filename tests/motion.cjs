// Record the running standalone editor, without adding a demo mode to the product.
const { chromium } = require('playwright-core');
const { mkdirSync } = require('node:fs');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');

const evidence = 'evidence/browser';
const viewport = {width:1440,height:960};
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
    await chapter('PhotoFrame Web 09     /     사진을 열고 프레임을 고릅니다.     ·     시연용 합성 이미지로 로딩을 천천히 보여 드립니다.');
    await session.send('Page.startScreencast',{format:'jpeg',quality:96});
    await pause(900);
    const input=page.waitForEvent('filechooser');
    await click(button('사진 열기'),120);
    // Synthetic landscapes make the individual frames identifiable without any personal files.
    const landscapes=await recorder.evaluate(()=>[
      ['#12455b','#ffc388','#cf5545','#fff0c9','#172c40'],
      ['#344567','#a4adc8','#fddca8','#fff2dd','#142039'],
      ['#113e4c','#659795','#ffd9af','#fff4cd','#082f3a'],
      ['#73464e','#d79072','#ffeab1','#fff6cc','#361c31'],
    ].map(([top,mid,end,light,ink],i)=>{
      const c=document.createElement('canvas');
      c.width=2160;c.height=1440;
      const ctx=c.getContext('2d');
      const sky=ctx.createLinearGradient(0,0,1680,840);
      sky.addColorStop(0,top);sky.addColorStop(.68,mid);sky.addColorStop(1,end);
      ctx.fillStyle=sky;ctx.fillRect(0,0,c.width,c.height);
      ctx.fillStyle=light;ctx.beginPath();
      ctx.arc([1480,590,1160,1620][i],[420,490,375,550][i],[185,117,144,235][i],0,Math.PI*2);ctx.fill();
      for(let j=0;j<7;j++){
        const phase=1.6*i+j*2.5;
        ctx.beginPath();ctx.moveTo(0,c.height);
        for(let x=0;x<=c.width;x+=3){
          let y=658+j*108+158*Math.sin(x/565+phase)+54*Math.cos(x/144+phase)+20*Math.sin(x/71+2*phase);
          for(let k=1;k<6;k++)y+=12/k*Math.sin(x/(27/k)+phase*k);
          ctx.lineTo(x,y);
        }
        ctx.lineTo(c.width,c.height);ctx.closePath();
        ctx.fillStyle=ink;ctx.globalAlpha=.17+j*.083;ctx.fill();
      }
      return c.toDataURL('image/jpeg',.94).split(',')[1];
    }));
    await (await input).setFiles(landscapes.map((data,i)=>({name:'Photo 0'+(i+1)+'.jpg',mimeType:'image/jpeg',buffer:Buffer.from(data,'base64')})));
    await button('Photo 01.jpg').waitFor();
    await page.locator('.workspace-loading').waitFor({state:'detached'});
    await chapter('02    사진 빼기와 되돌리기');
    await pause(600);
    await page.locator('.strip-item').last().hover();
    await click(button('Photo 04.jpg 목록에서 빼기'),1050);
    await click(button('되돌리기'),650);
    await chapter('03    프레임    ·    사진으로 비교하고 배치 안내를 확인합니다.');
    await pause(700);
    await click(button('사진'),950);
    await click(button('세로 띠지'),1000);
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
    await page.locator('[data-frame-input=caption]:visible').pressSequentially('CITY LIGHT',{delay:85});
    await pause(990);
    await click(button('하단 확대'),1100);
    await click(button('하단 닫기'),350);
    await chapter('05    배치    ·    문구를 선택하고 방향키로 위치를 조절합니다.');
    await click(tab('배치'),920);
    const caption=page.locator('.frame-footer-hit[data-frame-element=caption]').first();
    await caption.focus();
    for(let n=0;n<5;n++){await caption.press('ArrowLeft');await pause(80);}
    await pause(600);
    await click(button('배치 완료'),450);
    await chapter('06    출력    ·    전체 보기와 출력 영역');
    await click(tab('출력'));
    await click(button('4:5'),1200);
    await click(button('출력 영역'),1150);
    await click(button('전체 보기'),850);
    await chapter('07    Ctrl + 휠    ·    작은 휠 입력 두 번으로 1.05배, 1.10배까지 확대합니다.');
    const box=await page.locator('.picture').boundingBox();
    for(let n=0;n<2;n++){
      await page.locator('.stage').evaluate((el,b)=>el.dispatchEvent(new WheelEvent('wheel',{
        ctrlKey:true,deltaY:-20,clientX:b.x+b.width*.58,clientY:b.y+b.height*.42,cancelable:true,bubbles:true,
      })),box);
      await pause(1050);
    }
    await click(button('화면에 맞추기'),530);
    await chapter('08    사진 1:1    ·    방향키로 이동하고 Esc로 화면에 맞춥니다.');
    await click(button('원배율 1:1'),1150);
    for(let n=0;n<6;n++){await page.keyboard.press('ArrowRight');await pause(90);}
    await pause(550);await page.keyboard.press('Escape');await pause(650);
    await chapter('09    모아보기    ·    선택한 두 장이 내보내기 창에서 열립니다.');
    await click(button('사진 모아보기'));
    const checks=page.locator('.photo-gallery input[type=checkbox]');
    await click(checks.nth(1),300);await click(checks.nth(2),550);
    await click(button('선택한 완성본 모아보기'),1700);
    await page.keyboard.press('Escape');await pause(650);
    await chapter('10    일괄 적용    ·    첫 번째 사진의 프레임을 두 장에 적용합니다.');
    await click(tab('프레임'));
    await click(page.getByText('내 프레임 스타일',{exact:true}));
    await click(button('프레임 일괄 적용…'),1500);
    await chapter('11    일괄 적용    ·    바뀐 첫 사진으로 이동합니다. 하단에서 현재 순번과 선택 장수를 함께 확인하세요.');
    await click(button('2장에 적용'),1800);
    await chapter('12    적용한 사진 미리보기    ·    변경한 사진만 선택되고 적용 내역이 표시됩니다.');
    await click(button('적용한 2장 미리보기'),2100);
    await click(button('닫기'),300);
    await chapter('13    실행 취소    ·    Ctrl + Z를 눌러도 두 번째 사진이 열려 있습니다. Ctrl + Y로 다시 적용합니다.');
    await page.keyboard.press('Control+z');await pause(1400);
    await page.keyboard.press('Control+y');await pause(1500);
    await chapter('14    내보내기    ·    선택한 두 장과 전체 결과 비교');
    await click(button('내보내기'),1000);
    await click(button('전체 4장 · ZIP'),1050);
    await click(button('Photo 01.jpg 확대 미리보기'),900);
    await click(button('다음 사진'),800);
    await click(button('미리보기 100%'),850);
    await click(button('확대 미리보기 닫기'),450);
    await chapter('15    저장    ·    모아보기에서 선택한 두 장을 ZIP으로 내려받습니다.');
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
