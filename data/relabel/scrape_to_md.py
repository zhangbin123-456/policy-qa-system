import pandas as pd
import requests
from bs4 import BeautifulSoup
import os
import time

def html_to_markdown(element):
    """
    一个简单的将 HTML 元素转换为 Markdown 文本的函数。
    为了保持依赖简单，这里使用基本的字符串处理。
    如果需要复杂的格式转换，建议安装 html2text 库。
    """
    if not element:
        return ""
    
    # 移除脚本和样式
    for script in element(["script", "style"]):
        script.decompose()
        
    text = element.get_text(separator='\n\n')
    # 简单的清理多余空行
    lines = (line.strip() for line in text.splitlines())
    chunks = (phrase.strip() for line in lines for phrase in line.split("  "))
    text = '\n'.join(chunk for chunk in chunks if chunk)
    return text

def main():
    input_file = 'manifest.tsv'
    
    # 检查文件是否存在
    if not os.path.exists(input_file):
        print(f"错误: 找不到文件 {input_file}，请确保它在当前目录下。")
        return

    # 读取 TSV 文件 (假设列之间是 Tab 分隔)
    try:
        df = pd.read_csv(input_file, sep='\t', dtype=str)
    except Exception as e:
        print(f"读取文件失败: {e}")
        return

    # 遍历每一行
    for index, row in df.iterrows():
        # 行号从 1 开始 (对应你的需求 n.md)
        file_num = index + 1 
        filename = f"{file_num}.md"
        
        url = row.get('source_url')
        title = row.get('title_key', '无标题')
        
        if pd.isna(url) or not url:
            print(f"[{file_num}] 跳过: URL 为空")
            continue

        print(f"[{file_num}] 正在抓取: {title} -> {url}")

        headers = {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
        }

        try:
            # 请求网页
            response = requests.get(url, headers=headers, timeout=15)
            response.raise_for_status() # 检查请求是否成功
            
            # 处理编码，防止中文乱码
            response.encoding = response.apparent_encoding
            
            soup = BeautifulSoup(response.text, 'html.parser')
            
            # 尝试提取正文内容
            # 不同的政府网站结构不同，这里尝试通用的提取方式
            # 你可以根据实际情况修改选择器，例如 soup.find('div', class_='article-content')
            content_element = soup.find('body') 
            
            content_md = html_to_markdown(content_element)

            # 写入 Markdown 文件
            with open(filename, 'w', encoding='utf-8') as f:
                f.write(f"# {title}\n\n")
                f.write(f"> 来源: {url}\n\n")
                f.write(content_md)
            
            print(f"    已保存: {filename}")
            
            # 礼貌性延时，避免请求过快被封 IP
            time.sleep(1)

        except Exception as e:
            print(f"    抓取失败: {e}")

if __name__ == "__main__":
    main()