from flask import Flask, send_from_directory

app = Flask(__name__, static_folder='.', static_url_path='')

@app.route('/')
def index():
    return send_from_directory('.', 'index.html')

@app.route('/resume-editor')
def editor():
    return send_from_directory('.', 'resume-editor.html')

@app.route('/<path:filename>')
def serve_file(filename):
    return send_from_directory('.', filename)

if __name__ == '__main__':
    print("Modern Resume Builder is running!")
    print("Open your browser at: http://localhost:5000")
    app.run(debug=True, port=5000)
