from pathlib import Path
import random,html
Path('public/posters').mkdir(exist_ok=True)
titles=['VƯỢT QUA|TINH HÀ','ĐẠI DƯƠNG|THỨC GIẤC','SÀI GÒN|MÙA NHỚ','KHU RỪNG|KỲ DIỆU','MẬT MÃ|BÓNG ĐÊM','CHUYẾN TÀU|CUỐI CÙNG','HÀNH TINH|SỐ 9','MÙA HÈ|RỰC RỠ','NGƯỜI GIỮ|BÌNH MINH','THÀNH PHỐ|NGỦ QUÊN','HÀNH TRÌNH|CỦA MÂY','GIỮA HAI|THẾ GIỚI','BẢN GIAO|HƯỞNG MƯA','ĐẢO CỦA|NHỮNG GIẤC MƠ','ĐƯỜNG ĐẾN|CHÂN TRỜI','NHỮNG NGƯỜI|BẠN NHỎ','BỨC THƯ TỪ|TƯƠNG LAI','CÁNH CỬA|THỜI GIAN','MÙA|TRĂNG XANH','ÁNH SÁNG|CUỐI ĐƯỜNG HẦM']
palettes=[('#061022','#274a78','#91d9ff'),('#011e2c','#087991','#76eee3'),('#190c22','#914955','#ffae78'),('#031d18','#2f6e4e','#e2c879'),('#101326','#6d244b','#ea536e'),('#0a1924','#436d86','#bbd1dd')]
for i,title in enumerate(titles):
 r=random.Random(i+67);a,b,c=palettes[i%6]
 stars=''.join(f'<circle cx="{r.randrange(400)}" cy="{r.randrange(550)}" r="{r.random()*1.7+.3}" fill="white" opacity="{r.random()*.7}"/>' for _ in range(100))
 art=''
 if i%6 in [0,4]:
  art=f'<circle cx="245" cy="240" r="133" fill="url(#planet)"/><ellipse cx="245" cy="240" rx="205" ry="37" fill="none" stroke="{c}" stroke-opacity=".45" stroke-width="3" transform="rotate(-32 245 240)"/><path d="M0 470L80 405 160 440 260 387 400 451V600H0Z" fill="{a}"/><path d="M171 433v-39m-8 3h16m-11 37-5 17m11-17 6 17" stroke="#ddd" stroke-width="5"/><circle cx="170" cy="385" r="8" fill="#ddd"/>'
 elif i%6==1:
  art=f'<circle cx="200" cy="180" r="72" fill="{c}" opacity=".6"/>'+''.join(f'<path d="M-20 {280+n*35}Q80 {235+n*35} 200 {285+n*35}T420 {280+n*35}V600H-20Z" fill="{b if n%2 else a}" opacity=".55"/>' for n in range(7))+'<path d="M170 280q25-40 60 0h-60m30 0v-60l45 55z" fill="#dbece4"/>'
 elif i%6==2:
  art=f'<circle cx="280" cy="200" r="85" fill="{c}" opacity=".85"/>'
  for j in range(18):
   h=r.randrange(55,220);x=j*25-20
   art+=f'<rect x="{x}" y="{440-h}" width="22" height="{h+40}" fill="{a}"/>'
   art+=''.join(f'<rect x="{x+4+k*9}" y="{450-h+l*14}" width="3" height="5" fill="{c}" opacity=".6"/>' for k in range(2) for l in range(h//15))
 elif i%6==3:
  art=f'<circle cx="200" cy="210" r="80" fill="{c}" opacity=".7"/><path d="M0 435Q200 280 400 430V600H0" fill="{a}"/>'
  for j in range(15):
   x=r.randrange(400);y=r.randrange(290,460);h=r.randrange(60,180)
   art+=f'<path d="M{x} {y-h}l-{h/3} {h}h{h*2/3}z" fill="{a}"/><path d="M{x} {y-h}v{h+30}" stroke="{a}" stroke-width="5"/>'
 else:
  art=f'<circle cx="200" cy="180" r="72" fill="{c}" opacity=".8"/><path d="M0 430 95 235 190 380 270 210 400 440V600H0" fill="{b}"/><path d="M0 455 100 350 200 430 320 310 400 470V600H0" fill="{a}"/><path d="M180 600 196 420h8l42 180" fill="{c}" opacity=".3"/>'
 lines=title.split('|')
 svg=f'''<svg xmlns="http://www.w3.org/2000/svg" width="400" height="600" viewBox="0 0 400 600"><defs><linearGradient id="bg" x2=".8" y2="1"><stop stop-color="{a}"/><stop offset="1" stop-color="{b}"/></linearGradient><radialGradient id="planet" cx=".25" cy=".2"><stop stop-color="{c}"/><stop offset=".5" stop-color="{b}"/><stop offset="1" stop-color="{a}"/></radialGradient><linearGradient id="fade" x2="0" y2="1"><stop stop-color="{a}" stop-opacity="0"/><stop offset="1" stop-color="{a}"/></linearGradient></defs><rect width="400" height="600" fill="url(#bg)"/>{stars}{art}<rect y="380" width="400" height="220" fill="url(#fade)"/><text x="200" y="41" text-anchor="middle" font-family="Arial" letter-spacing="5" font-size="10" fill="white" opacity=".75">CINESTAR ORIGINAL STORIES</text><text x="200" y="500" text-anchor="middle" font-family="Arial, sans-serif" font-weight="900" font-size="{31 if max(map(len,lines))>12 else 37}" fill="#fff">{html.escape(lines[0])}</text><text x="200" y="545" text-anchor="middle" font-family="Arial, sans-serif" font-weight="900" font-size="{29 if len(lines[1])>13 else 38}" fill="#fff">{html.escape(lines[1])}</text><text x="200" y="579" text-anchor="middle" font-family="Arial" letter-spacing="3" font-size="9" fill="{c}">A WORLD BEYOND THE SCREEN</text></svg>'''
 Path(f'public/posters/movie-{i}.svg').write_text(svg)
Path('public/assets/combo.svg').write_text('''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 240"><defs><radialGradient id="g"><stop stop-color="#46262a"/><stop offset="1" stop-color="#151821"/></radialGradient></defs><rect width="320" height="240" rx="16" fill="url(#g)"/><path d="M70 92h110l-15 120H88Z" fill="#e50914"/><path d="m90 92 12 120m18-120 2 120m23-120-8 120m28-120-12 120" stroke="#fff" stroke-width="13"/><g fill="#f6d776" stroke="#e9b94e" stroke-width="2"><circle cx="83" cy="89" r="17"/><circle cx="107" cy="70" r="22"/><circle cx="134" cy="80" r="20"/><circle cx="164" cy="84" r="20"/><circle cx="141" cy="56" r="18"/><circle cx="95" cy="99" r="18"/><circle cx="122" cy="98" r="17"/><circle cx="152" cy="103" r="18"/></g><path d="m206 95 8-58h7l-8 60" fill="#eee"/><path d="M186 100h63l-9 110h-44Z" fill="#aa151e"/><ellipse cx="218" cy="100" rx="34" ry="7" fill="#eee"/><text x="218" y="151" fill="white" font-family="Arial" font-size="16" font-weight="bold" text-anchor="middle">CINE</text><text x="218" y="171" fill="white" font-family="Arial" font-size="16" font-weight="bold" text-anchor="middle">STAR</text></svg>''')
